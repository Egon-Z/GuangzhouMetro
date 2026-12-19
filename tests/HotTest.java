package com.egon.guangzhoumetro;
import java.io.*;
import java.nio.file.*;

public class HotTest {
    static void require(boolean ok) {
        if (!ok) throw new AssertionError();
    }
    static void reject(HotPage h, byte[] data, String tag) throws Exception {
        try { h.stage(data,tag); } catch (Exception expected) { return; }
        throw new AssertionError("accepted invalid update");
    }
    public static void main(String[] args) throws Exception {
        File dir = Files.createTempDirectory(Paths.get(args[0]),"android").toFile();
        byte[] data = Files.readAllBytes(Paths.get(args[0],"test.gzm"));
        String mod = Files.readString(Paths.get(args[0],"public.txt"));
        HotPage h = new HotPage(dir,"3.3.0",mod);
        reject(h,data,"v3.3.2");
        reject(new HotPage(dir,"3.2.2",mod),data,"v3.3.1");
        h.stage(data,"v3.3.1");
        require(h.staged() && h.page.contains("地图") && h.version().equals("3.3.1"));
        require(new HotPage(dir,"3.3.0",mod).page == null);
        h.commit();
        HotPage loaded = new HotPage(dir,"3.3.0",mod);
        require(!loaded.staged() && loaded.current.equals("3.3.1") && loaded.page.equals(h.page));
        reject(loaded,data,"v3.3.1");
        byte[] newer = Files.readAllBytes(Paths.get(args[0],"next.gzm"));
        loaded.stage(newer,"v3.3.2");
        require(new HotPage(dir,"3.3.0",mod).current.equals("3.3.1"));
        loaded.rollback(h.page);
        require(!loaded.staged() && loaded.current.equals("3.3.1") && loaded.page.equals(h.page));
        loaded.stage(newer,"v3.3.2");
        loaded.commit();
        require(new HotPage(dir,"3.3.0",mod).current.equals("3.3.2"));
        require(new HotPage(dir,"3.3.1",mod,"3.3.0").current.equals("3.3.2"));
        newer[newer.length-1] ^= 1;
        Files.write(new File(dir,h.asset).toPath(),newer);
        require(new HotPage(dir,"3.3.0",mod).page == null);
        System.out.println("Android content verification OK");
    }
}
