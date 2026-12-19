using System;
using System.IO;
using System.Text;
class HotTest {
    static void Require(bool ok) { if (!ok) throw new Exception("assertion failed"); }
    static void Reject(HotPage h, byte[] data, string tag) {
        try { h.Stage(data,tag); } catch (Exception) { return; }
        throw new Exception("accepted invalid update");
    }
    static void Main(string[] args) {
        string dir = Directory.CreateDirectory(Path.Combine(args[0],Guid.NewGuid().ToString())).FullName;
        byte[] data = File.ReadAllBytes(Path.Combine(args[0],"test.gzm"));
        string mod = File.ReadAllText(Path.Combine(args[0],"public.txt"));
        var h = new HotPage(dir,"3.3.0",mod);
        Reject(h,data,"v3.3.2");
        Reject(new HotPage(dir,"3.2.2",mod),data,"v3.3.1");
        h.Stage(data,"v3.3.1");
        Require(h.Staged && Encoding.UTF8.GetString(h.Page).Contains("地图") && h.Expected == "3.3.1");
        Require(new HotPage(dir,"3.3.0",mod).Page == null);
        h.Commit();
        var loaded = new HotPage(dir,"3.3.0",mod);
        Require(!loaded.Staged && loaded.Current=="3.3.1");
        Reject(loaded,data,"v3.3.1");
        byte[] newer = File.ReadAllBytes(Path.Combine(args[0],"next.gzm"));
        loaded.Stage(newer,"v3.3.2");
        Require(new HotPage(dir,"3.3.0",mod).Current=="3.3.1");
        loaded.Rollback(h.Page);
        Require(!loaded.Staged && loaded.Current=="3.3.1" && loaded.Page==h.Page);
        loaded.Stage(newer,"v3.3.2");
        loaded.Commit();
        Require(new HotPage(dir,"3.3.0",mod).Current=="3.3.2");
        Require(new HotPage(dir,"3.3.1",mod,"3.3.0").Current=="3.3.2");
        newer[newer.Length-1] ^= 1;
        File.WriteAllBytes(Path.Combine(dir,h.Asset),newer);
        Require(new HotPage(dir,"3.3.0",mod).Page==null);
        Console.WriteLine("Windows content verification OK");
    }
}
