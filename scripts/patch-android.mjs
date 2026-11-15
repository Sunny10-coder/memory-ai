import { readFileSync, writeFileSync } from "node:fs";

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
    xml = xml.replace(
      "<application",
      `<uses-permission android:name="${name}" />\n    <application`,
    );
  }
}

writeFileSync(path, xml);
console.log("Patched Android permissions");
