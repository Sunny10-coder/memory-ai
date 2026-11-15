import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const path = "android/app/src/main/AndroidManifest.xml";
let xml = readFileSync(path, "utf8");
const permissions = [
  "android.permission.CAMERA",
  "android.permission.RECORD_AUDIO",
  "android.permission.MODIFY_AUDIO_SETTINGS",
  "android.permission.READ_MEDIA_IMAGES",
];

if (!xml.includes("android.hardware.camera")) {
  xml = xml.replace(
    "<application",
    '<uses-feature android:name="android.hardware.camera" android:required="false" />\n    <uses-feature android:name="android.hardware.microphone" android:required="false" />\n\n    <application',
  );
}

for (const name of permissions) {
  if (!xml.includes(name)) {
    xml = xml.replace("<application", `<uses-permission android:name="${name}" />\n    <application`);
  }
}

if (!xml.includes("android.intent.action.SEND")) {
  xml = xml.replace(
    /<category android:name="android\.intent\.category\.LAUNCHER"\s*\/>\s*<\/intent-filter>/,
    `<category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.SEND" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="text/plain" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.SEND" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="text/*" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.SEND" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="image/*" />
            </intent-filter>`,
  );
}

writeFileSync(path, xml);

const activityDir = "android/app/src/main/java/com/memoryai/app";
mkdirSync(activityDir, { recursive: true });
writeFileSync(
  `${activityDir}/MainActivity.java`,
  `package com.memoryai.app;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        deliverShare(getIntent(), 0);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        deliverShare(intent, 0);
    }

    private void deliverShare(Intent intent, int attempt) {
        if (intent == null || attempt > 8) return;
        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action)) return;
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (text == null) text = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        if (text == null) text = "";
        Bridge bridge = getBridge();
        if (bridge == null || bridge.getWebView() == null) {
            getWindow().getDecorView().postDelayed(() -> deliverShare(intent, attempt + 1), 350);
            return;
        }
        try {
            JSONObject payload = new JSONObject();
            payload.put("text", text);
            String js = "window.dispatchEvent(new CustomEvent('memory-share',{detail:" + payload.toString() + "}))";
            bridge.getWebView().post(() -> bridge.getWebView().evaluateJavascript(js, null));
            intent.setAction(null);
        } catch (Exception ignored) {
        }
    }
}
`,
);
console.log("Patched Android permissions and the share target");
