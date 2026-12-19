using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

sealed class HotPage {
    public readonly string Asset;
    public string Current { get; private set; }
    public byte[] Page { get; private set; }
    public bool Staged { get { return candidate != null; } }
    public string Expected { get { return Staged ? next : Current; } }
    readonly string shell, file, bundled;
    readonly RSAParameters key;
    byte[] candidate;
    string next;

    public HotPage(string dir, string version, string modulus, string compatibility = null) {
        Current = bundled = version;
        shell = compatibility ?? version;
        Asset = "GuangzhouMetro-" + shell + ".gzm";
        file = Path.Combine(dir,Asset);
        key = new RSAParameters { Modulus=Convert.FromBase64String(modulus), Exponent=new byte[]{1,0,1} };
        try {
            if (File.Exists(file) && new FileInfo(file).Length <= 4194304) {
                Stage(File.ReadAllBytes(file),null);
                Current = next;
                candidate = null;
            }
        } catch (Exception) { Page = null; }
    }
    public void Stage(byte[] data, string expected) {
        candidate = null;
        if (data.Length <= 384 || data.Length > 4194304) throw new InvalidDataException();
        var signature = new byte[384];
        Buffer.BlockCopy(data,0,signature,0,384);
        using (var rsa = new RSACryptoServiceProvider(new CspParameters(24))) {
            rsa.PersistKeyInCsp = false;
            rsa.ImportParameters(key);
            using (var sha = SHA256.Create()) {
                if (!rsa.VerifyHash(sha.ComputeHash(data,384,data.Length-384),
                    CryptoConfig.MapNameToOID("SHA256"),signature)) throw new InvalidDataException();
            }
        }
        int end = Array.IndexOf(data,(byte)10,384);
        if (end < 384 || end > 448) throw new InvalidDataException();
        var header = Encoding.ASCII.GetString(data,384,end-384);
        string prefix = "GZM1 " + shell + " ";
        if (!header.StartsWith(prefix,StringComparison.Ordinal)) throw new InvalidDataException();
        string tag = header.Substring(prefix.Length);
        if (!Regex.IsMatch(tag,@"\Av(0|[1-9][0-9]{0,4})(\.(0|[1-9][0-9]{0,4})){2}\z") ||
            (expected != null && tag != expected) || new Version(tag.Substring(1)) <= new Version(Current))
            throw new InvalidDataException();
        next = tag.Substring(1);
        Page = new byte[data.Length-end-1];
        Buffer.BlockCopy(data,end+1,Page,0,Page.Length);
        candidate = data;
    }
    public void Rollback(byte[] previous) {
        if (!Staged) {
            // A previously accepted cache no longer boots. Use the bundled copy.
            try { File.Delete(file); } catch (Exception) {}
            Current = bundled;
        }
        Page = previous;
        candidate = null;
    }
    public void Commit() {
        if (!Staged) return;
        var tmp = file + "." + Guid.NewGuid().ToString("N");
        try {
            File.WriteAllBytes(tmp,candidate);
            if (File.Exists(file)) File.Replace(tmp,file,null);
            else File.Move(tmp,file);
            Current = next;
            candidate = null;
        } finally { if (File.Exists(tmp)) File.Delete(tmp); }
    }
}
