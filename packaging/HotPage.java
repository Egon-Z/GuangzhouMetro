package com.egon.guangzhoumetro;

import java.io.*;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.security.spec.RSAPublicKeySpec;
import java.util.*;

final class HotPage {
    static final int LIMIT = 4194304;
    final String shell, asset, bundled;
    private final File file;
    private final PublicKey key;
    private byte[] candidate;
    private String next;
    String current, page;

    HotPage(File dir, String version, String modulus) throws Exception {
        this(dir,version,modulus,version);
    }

    HotPage(File dir, String version, String modulus, String compatibility) throws Exception {
        shell = compatibility;
        bundled = current = version;
        asset = "GuangzhouMetro-" + shell + ".gzm";
        file = new File(dir,asset);
        key = KeyFactory.getInstance("RSA").generatePublic(new RSAPublicKeySpec(
            new BigInteger(1, Base64.getDecoder().decode(modulus.trim())), BigInteger.valueOf(65537)));
        if (file.isFile() && file.length() <= LIMIT) {
            try {
                stage(Files.readAllBytes(file.toPath()),null);
                current = next;
                candidate = null;
            } catch (Exception ignored) { page = null; }
        }
    }

    static boolean newer(String tag, String local) {
        if (!tag.matches("v(0|[1-9][0-9]{0,4})(\\.(0|[1-9][0-9]{0,4})){2}")) return false;
        String[] a = tag.substring(1).split("\\."), b = local.split("\\.");
        for (int i=0;i<3;i++) {
            int diff = Integer.parseInt(a[i])-Integer.parseInt(b[i]);
            if (diff != 0) return diff > 0;
        }
        return false;
    }

    void stage(byte[] data, String expected) throws Exception {
        candidate = null;
        if (data.length <= 384 || data.length > LIMIT) throw new IOException();
        Signature verifier = Signature.getInstance("SHA256withRSA");
        verifier.initVerify(key);
        verifier.update(data,384,data.length-384);
        if (!verifier.verify(data,0,384)) throw new SignatureException();
        String body = new String(data,384,data.length-384,StandardCharsets.UTF_8);
        int end = body.indexOf('\n');
        String prefix = "GZM1 " + shell + " ";
        if (!body.startsWith(prefix) || end < prefix.length()) throw new IOException();
        String tag = body.substring(prefix.length(),end);
        if ((expected != null && !tag.equals(expected)) || !newer(tag,current)) throw new IOException();
        next = tag.substring(1);
        page = body.substring(end+1);
        candidate = data;
    }

    boolean staged() { return candidate != null; }
    String version() { return staged() ? next : current; }

    // Do not touch the last working page until the new map has rendered.
    void rollback(String previous) {
        if (!staged()) {
            file.delete();
            current = bundled;
        }
        page = previous;
        candidate = null;
    }
    void commit() throws IOException {
        if (!staged()) return;
        File tmp = File.createTempFile("gzm", ".part",file.getParentFile());
        try {
            try (FileOutputStream out = new FileOutputStream(tmp)) {
                out.write(candidate);
                out.getFD().sync();
            }
            Files.move(tmp.toPath(),file.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            current = next;
            candidate = null;
        } finally { tmp.delete(); }
    }
}
