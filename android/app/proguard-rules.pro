# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# Capacitor core & plugins are discovered reflectively via @CapacitorPlugin.
# Keeping plugin classes, annotations, callback methods, and WebView bridge
# classes ensures release builds with minifyEnabled true retain App,
# Filesystem, Share, Haptics, and StatusBar.
-keepattributes *Annotation*,EnclosingMethod,InnerClasses,Signature
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keep @com.getcapacitor.NativePlugin class * { *; }
-keep public class * extends com.getcapacitor.Plugin {
    public <init>(...);
    @com.getcapacitor.PluginMethod public *;
    @com.getcapacitor.annotation.PermissionCallback *;
    @com.getcapacitor.annotation.ActivityCallback *;
}
-keep public class * extends com.getcapacitor.BridgeActivity { *; }
-keep public class com.getcapacitor.Bridge { *; }
-keep public class com.getcapacitor.BridgeWebViewClient { *; }
-keep public class com.getcapacitor.BridgeWebChromeClient { *; }
-keep public class com.getcapacitor.MessageHandler { *; }
-keep public class com.getcapacitor.WebViewLocalServer { *; }
-keep public class com.getcapacitor.PluginCall { *; }
-keep public class com.getcapacitor.PluginConfig { *; }
-keep public class com.getcapacitor.JSObject { *; }
-keep public class com.getcapacitor.JSArray { *; }
-keep public class com.getcapacitor.JSValue { *; }
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep public class com.ateliertouch.studio.MainActivity { *; }
-dontwarn com.getcapacitor.**
-dontwarn org.apache.cordova.**
