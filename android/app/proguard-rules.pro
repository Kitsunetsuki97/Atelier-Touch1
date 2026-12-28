# ProGuard / R8 rules for Atelier Touch (pure Android + C++20/NDK)

-keepattributes *Annotation*,EnclosingMethod,InnerClasses,Signature

# Preserve WebView JavascriptInterface and native JNI entry points
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclasseswithmembernames class * {
    native <methods>;
}
-keep public class com.ateliertouch.studio.MainActivity { *; }
-keep public class com.ateliertouch.studio.AtelierNativeBridge { *; }
