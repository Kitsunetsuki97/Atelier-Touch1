# ProGuard / R8 rules for Atelier Touch (pure native Android + C++20/NDK)

-keepattributes *Annotation*,EnclosingMethod,InnerClasses,Signature

# Preserve native JNI entry points
-keepclasseswithmembernames class * {
    native <methods>;
}
-keep public class com.ateliertouch.studio.MainActivity { *; }
-keep public class com.ateliertouch.studio.NativeEngineBridge { *; }

# OkHttp / Okio release R8 compatibility
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn javax.annotation.**
-dontwarn org.codehaus.mojo.animal_sniffer.**

