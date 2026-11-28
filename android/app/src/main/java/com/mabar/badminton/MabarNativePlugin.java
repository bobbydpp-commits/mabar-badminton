package com.mabar.badminton;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.net.ssl.HttpsURLConnection;

/**
 * Fitur native kecil: cek & pasang update (dengan verifikasi SHA-256), simpan/buka file backup lewat
 * pemilih file sistem (tanpa izin penyimpanan), dan salin teks. URL update DIKUNCI di sini, bukan dari JavaScript.
 */
@CapacitorPlugin(name = "MabarNative")
public class MabarNativePlugin extends Plugin {

    private static final String OWNER_REPO = "bobbydpp-commits/mabar-badminton";
    private static final String VERSION_URL = "https://bobbydpp-commits.github.io/mabar-badminton/version.json";
    private static final String RELEASE_PREFIX = "https://github.com/" + OWNER_REPO + "/releases/download/";
    private static final Set<String> HOSTS = new HashSet<>(Arrays.asList(
        "bobbydpp-commits.github.io", "github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com"));
    private static final int MAX_META = 64 * 1024;
    private static final long MAX_APK = 80L * 1024 * 1024;
    private static final int MAX_TEXT = 1024 * 1024;

    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private volatile JSONObject pending;

    static final class UpdErr extends Exception {
        final String code;
        UpdErr(String code, String msg) { super(msg); this.code = code; }
    }

    interface Progress { void on(long done, long total); }

    // ---------------------------------------------------------------- update

    @PluginMethod
    public void check(PluginCall call) {
        io.execute(() -> {
            try {
                byte[] body = fetch(VERSION_URL, MAX_META, null, null, null);
                JSONObject j = new JSONObject(new String(body, StandardCharsets.UTF_8));
                String version = j.getString("version");
                long code = j.getLong("versionCode");
                String apkUrl = j.getString("apkUrl");
                String sha = j.getString("sha256").toLowerCase(Locale.ROOT);
                String notes = j.optString("notes", "");
                if (!version.matches("^\\d{1,3}\\.\\d{1,2}\\.\\d{1,2}$") || code <= 0
                    || !apkUrl.startsWith(RELEASE_PREFIX + "v" + version + "/") || !apkUrl.endsWith(".apk")
                    || apkUrl.contains("..") || !sha.matches("^[0-9a-f]{64}$")) {
                    throw new UpdErr("BAD_META", "Info versi tidak valid");
                }
                if (notes.length() > 500) notes = notes.substring(0, 500);
                boolean available = code > currentVersionCode();
                pending = available ? j : null;
                JSObject r = new JSObject();
                r.put("available", available);
                r.put("version", version);
                r.put("versionCode", code);
                r.put("notes", notes);
                call.resolve(r);
            } catch (UpdErr e) {
                call.reject(e.getMessage(), e.code);
            } catch (IOException e) {
                call.reject("Offline", "OFFLINE");
            } catch (Exception e) {
                call.reject("Info versi tidak valid", "BAD_META");
            }
        });
    }

    @PluginMethod
    public void install(PluginCall call) {
        final JSONObject meta = pending;
        if (meta == null) { call.reject("Belum ada update", "BAD_META"); return; }
        io.execute(() -> {
            try {
                String apkUrl = meta.getString("apkUrl");
                String expected = meta.getString("sha256").toLowerCase(Locale.ROOT);
                File dir = new File(getContext().getCacheDir(), "updates");
                if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("cache");
                File apk = new File(dir, "update.apk");
                if (!(apk.isFile() && expected.equals(sha256(apk)))) {
                    File[] old = dir.listFiles();
                    if (old != null) for (File f : old) //noinspection ResultOfMethodCallIgnored
                        f.delete();
                    File tmp = new File(dir, "download.tmp");
                    MessageDigest md = MessageDigest.getInstance("SHA-256");
                    final int[] lastPct = {-1};
                    fetch(apkUrl, MAX_APK, tmp, md, (done, total) -> {
                        if (total <= 0) return;
                        int pct = (int) (done * 100 / total);
                        if (pct != lastPct[0]) {
                            lastPct[0] = pct;
                            JSObject p = new JSObject();
                            p.put("percent", pct);
                            notifyListeners("progress", p);
                        }
                    });
                    String got = hex(md.digest());
                    if (!expected.equals(got)) {
                        //noinspection ResultOfMethodCallIgnored
                        tmp.delete();
                        throw new UpdErr("HASH_MISMATCH", "SHA-256 tidak cocok");
                    }
                    if (!tmp.renameTo(apk)) throw new IOException("rename");
                }
                verifyPackage(apk);
                getActivity().runOnUiThread(() -> launchInstaller(call, apk));
            } catch (UpdErr e) {
                call.reject(e.getMessage(), e.code);
            } catch (IOException e) {
                call.reject("Unduhan gagal", "OFFLINE");
            } catch (Exception e) {
                call.reject("Update gagal", "FAILED");
            }
        });
    }

    private void launchInstaller(PluginCall call, File apk) {
        Context ctx = getContext();
        PackageManager pm = ctx.getPackageManager();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !pm.canRequestPackageInstalls()) {
            Intent s = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.getPackageName()));
            s.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try { ctx.startActivity(s); } catch (Exception ignored) { }
            call.reject("Izin instal dibutuhkan", "NEED_PERMISSION");
            return;
        }
        Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", apk);
        Intent i = new Intent(Intent.ACTION_VIEW);
        i.setDataAndType(uri, "application/vnd.android.package-archive");
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            ctx.startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("Penginstal tidak bisa dibuka", "FAILED");
        }
    }

    /** APK harus untuk paket ini, versi lebih baru, dan (bila terbaca) ditandatangani kunci yang sama. */
    @SuppressWarnings("deprecation")
    private void verifyPackage(File apk) throws Exception {
        Context ctx = getContext();
        PackageManager pm = ctx.getPackageManager();
        String pkg = ctx.getPackageName();
        int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo a = pm.getPackageArchiveInfo(apk.getPath(), flags);
        if (a == null || !pkg.equals(a.packageName)) throw new UpdErr("BAD_PACKAGE", "Paket berbeda");
        long code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? a.getLongVersionCode() : a.versionCode;
        if (code <= currentVersionCode()) throw new UpdErr("BAD_PACKAGE", "Versi tidak lebih baru");
        Signature[] archive = signers(a);
        Signature[] installed = signers(pm.getPackageInfo(pkg, flags));
        if (archive != null && archive.length > 0 && installed != null) {
            Set<String> x = new HashSet<>(), y = new HashSet<>();
            for (Signature s : archive) x.add(s.toCharsString());
            for (Signature s : installed) y.add(s.toCharsString());
            if (!x.equals(y)) throw new UpdErr("BAD_PACKAGE", "Tanda tangan berbeda");
        }
    }

    @SuppressWarnings("deprecation")
    private static Signature[] signers(PackageInfo p) {
        if (p == null) return null;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            return p.signingInfo == null ? null : p.signingInfo.getApkContentsSigners();
        }
        return p.signatures;
    }

    @SuppressWarnings("deprecation")
    private long currentVersionCode() throws PackageManager.NameNotFoundException {
        Context ctx = getContext();
        PackageInfo p = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? p.getLongVersionCode() : p.versionCode;
    }

    /** HTTPS GET dengan redirect manual: setiap lompatan wajib https dan host yang diizinkan. */
    private static byte[] fetch(String url, long max, File out, MessageDigest md, Progress prog) throws IOException, UpdErr {
        String cur = url;
        for (int hop = 0; hop < 6; hop++) {
            URL u = new URL(cur);
            if (!"https".equals(u.getProtocol()) || !HOSTS.contains(u.getHost()) || (u.getPort() != -1 && u.getPort() != 443)) {
                throw new UpdErr("BAD_META", "Host tidak diizinkan");
            }
            HttpsURLConnection c = (HttpsURLConnection) u.openConnection();
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setConnectTimeout(15000);
            c.setReadTimeout(30000);
            c.setRequestProperty("User-Agent", "MabarBadminton-Updater");
            try {
                int status = c.getResponseCode();
                if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                    String loc = c.getHeaderField("Location");
                    if (loc == null) throw new IOException("redirect");
                    cur = new URL(u, loc).toString();
                    continue;
                }
                if (status != 200) throw new IOException("HTTP " + status);
                long total = c.getContentLengthLong();
                if (total > max) throw new UpdErr("TOO_LARGE", "Terlalu besar");
                try (InputStream in = c.getInputStream();
                     OutputStream os = out != null ? new FileOutputStream(out) : new ByteArrayOutputStream()) {
                    byte[] buf = new byte[64 * 1024];
                    long done = 0;
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        done += n;
                        if (done > max) throw new UpdErr("TOO_LARGE", "Terlalu besar");
                        os.write(buf, 0, n);
                        if (md != null) md.update(buf, 0, n);
                        if (prog != null) prog.on(done, total);
                    }
                    return out != null ? null : ((ByteArrayOutputStream) os).toByteArray();
                }
            } finally {
                c.disconnect();
            }
        }
        throw new IOException("Terlalu banyak redirect");
    }

    private static String sha256(File f) {
        try (InputStream in = new FileInputStream(f)) {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) != -1) md.update(buf, 0, n);
            return hex(md.digest());
        } catch (Exception e) {
            return "";
        }
    }

    private static String hex(byte[] b) {
        StringBuilder sb = new StringBuilder(b.length * 2);
        for (byte x : b) sb.append(String.format(Locale.ROOT, "%02x", x));
        return sb.toString();
    }

    // ---------------------------------------------------------------- backup / pulihkan

    @PluginMethod
    public void saveText(PluginCall call) {
        String text = call.getString("text", "");
        String name = call.getString("filename", "mabar-backup.json").replaceAll("[^A-Za-z0-9._-]", "_");
        if (text == null || text.length() > MAX_TEXT * 2) { call.reject("Data terlalu besar", "TOO_LARGE"); return; }
        if (!name.endsWith(".json")) name = name + ".json";
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("application/json");
        i.putExtra(Intent.EXTRA_TITLE, name);
        startActivityForResult(call, i, "onSaved");
    }

    @ActivityCallback
    private void onSaved(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getData() != null ? result.getData().getData() : null;
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            JSObject r = new JSObject();
            r.put("saved", false);
            call.resolve(r);
            return;
        }
        final String text = call.getString("text", "");
        io.execute(() -> {
            try (OutputStream os = getContext().getContentResolver().openOutputStream(uri, "wt")) {
                if (os == null) throw new IOException("stream");
                os.write(text.getBytes(StandardCharsets.UTF_8));
                JSObject r = new JSObject();
                r.put("saved", true);
                call.resolve(r);
            } catch (Exception e) {
                call.reject("Gagal menyimpan", "FAILED");
            }
        });
    }

    @PluginMethod
    public void openText(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        i.putExtra(Intent.EXTRA_MIME_TYPES, new String[] {"application/json", "text/plain", "application/octet-stream"});
        startActivityForResult(call, i, "onOpened");
    }

    @ActivityCallback
    private void onOpened(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getData() != null ? result.getData().getData() : null;
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            call.reject("Dibatalkan", "CANCELED");
            return;
        }
        io.execute(() -> {
            try (InputStream in = getContext().getContentResolver().openInputStream(uri)) {
                if (in == null) throw new IOException("stream");
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                byte[] buf = new byte[16 * 1024];
                int n;
                while ((n = in.read(buf)) != -1) {
                    bo.write(buf, 0, n);
                    if (bo.size() > MAX_TEXT) { call.reject("File terlalu besar", "TOO_LARGE"); return; }
                }
                JSObject r = new JSObject();
                r.put("text", new String(bo.toByteArray(), StandardCharsets.UTF_8));
                call.resolve(r);
            } catch (Exception e) {
                call.reject("Gagal membaca file", "FAILED");
            }
        });
    }

    // ---------------------------------------------------------------- salin rekap

    @PluginMethod
    public void copyText(PluginCall call) {
        String text = call.getString("text", "");
        if (text == null || text.length() > MAX_TEXT) { call.reject("Terlalu panjang", "TOO_LARGE"); return; }
        getActivity().runOnUiThread(() -> {
            ClipboardManager cm = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm == null) { call.reject("Clipboard tidak tersedia", "FAILED"); return; }
            cm.setPrimaryClip(ClipData.newPlainText("Rekap mabar", text));
            call.resolve();
        });
    }
}
