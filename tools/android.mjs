// Chạy sau `npx cap add android`: gắn biểu tượng, quyền camera, cầu nối in và chữ kí.
import sharp from 'sharp'
import { mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'fs'
const A = 'android/app/src/main', res = `${A}/res`, pkg = `${A}/java/vn/forma/app`
for (const [d, k] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
  const dir = `${res}/mipmap-${d}`; mkdirSync(dir, { recursive: true })
  for (const n of ['ic_launcher', 'ic_launcher_round']) await sharp('public/icon-512.png').resize(48 * k).png().toFile(`${dir}/${n}.png`)
  await sharp('assets/icon-foreground.png').resize(108 * k).png().toFile(`${dir}/ic_launcher_foreground.png`)
}
rmSync(`${res}/drawable-v24/ic_launcher_foreground.xml`, { force: true }); rmSync(`${res}/drawable/ic_launcher_background.xml`, { force: true })
writeFileSync(`${res}/values/ic_launcher_background.xml`, '<?xml version="1.0" encoding="utf-8"?>\n<resources><color name="ic_launcher_background">#26604E</color></resources>\n')
mkdirSync(`${res}/mipmap-anydpi-v26`, { recursive: true })
for (const n of ['ic_launcher', 'ic_launcher_round']) writeFileSync(`${res}/mipmap-anydpi-v26/${n}.xml`, '<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/ic_launcher_background"/><foreground android:drawable="@mipmap/ic_launcher_foreground"/></adaptive-icon>\n')
let m = readFileSync(`${A}/AndroidManifest.xml`, 'utf8')
if (!m.includes('permission.CAMERA')) m = m.replace('</manifest>', '    <uses-permission android:name="android.permission.CAMERA" />\n    <uses-permission android:name="android.permission.VIBRATE" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n</manifest>')
writeFileSync(`${A}/AndroidManifest.xml`, m)
writeFileSync(`${pkg}/MainActivity.java`, `package vn.forma.app;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle state) {
        registerPlugin(FormaNative.class);
        super.onCreate(state);
        View root = findViewById(android.R.id.content);
        root.setBackgroundColor(Color.parseColor("#1f4d3f"));
        WindowCompat.getInsetsController(getWindow(), root).setAppearanceLightStatusBars(false);
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, i) -> {
            Insets b = i.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            v.setPadding(b.left, b.top, b.right, b.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
    }
}
`)
writeFileSync(`${pkg}/FormaNative.java`, `package vn.forma.app;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.print.PrintAttributes;
import android.print.PrintManager;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "FormaNative")
public class FormaNative extends Plugin {
    @PluginMethod
    public void print(PluginCall call) {
        String name = call.getString("name", "Forma");
        getActivity().runOnUiThread(() -> {
            PrintManager pm = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
            PrintAttributes a = new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build();
            pm.print(name, getBridge().getWebView().createPrintDocumentAdapter(name), a);
            call.resolve();
        });
    }

    @PluginMethod
    public void open(PluginCall call) {
        String url = call.getString("url", "");
        if (!url.startsWith("https://")) { call.reject("url"); return; }
        getActivity().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        call.resolve();
    }
}
`)
const n = process.env.APP_BUILD ?? '1', v = process.env.APP_VERSION ?? '1.0.0'
let g = readFileSync('android/app/build.gradle', 'utf8').replace(/versionCode \d+/, `versionCode ${n}`).replace(/versionName "[^"]*"/, `versionName "${v}"`)
if (existsSync('android/app/forma.keystore') && !g.includes('signingConfigs')) g = g.replace('buildTypes {', `signingConfigs {\n        release {\n            storeFile file('forma.keystore')\n            storePassword System.getenv('KEY_PASS')\n            keyAlias 'forma'\n            keyPassword System.getenv('KEY_PASS')\n        }\n    }\n    buildTypes {`).replace('minifyEnabled false', 'minifyEnabled false\n            signingConfig signingConfigs.release')
writeFileSync('android/app/build.gradle', g)
import { readdirSync } from 'fs'
const splash = await sharp({ create: { width: 640, height: 640, channels: 4, background: '#1f4d3f' } }).composite([{ input: await sharp('assets/icon-foreground.png').resize(420).toBuffer() }]).png().toBuffer()
for (const d of readdirSync(res).filter(x => /^drawable-(land|port)/.test(x))) rmSync(`${res}/${d}`, { recursive: true })
writeFileSync(`${res}/drawable/splash.png`, splash)
