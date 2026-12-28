# ProGuard / R8 rules for Atelier Touch (pure native Android + C++20/NDK)

-keepattributes *Annotation*,EnclosingMethod,InnerClasses,Signature

# Preserve native JNI entry points
-keepclasseswithmembernames class * {
    native <methods>;
}
-keep public class com.ateliertouch.studio.MainActivity { *; }
-keep public class com.ateliertouch.studio.NativeEngineBridge { *; }
