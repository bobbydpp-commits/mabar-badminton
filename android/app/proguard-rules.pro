# R8 aktif untuk release. Aturan Capacitor sendiri ikut lewat consumerProguardFiles.
-keep class com.mabar.badminton.MabarNativePlugin { *; }
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes *Annotation*
# Sembunyikan nama file sumber di stack trace.
-renamesourcefileattribute SourceFile
