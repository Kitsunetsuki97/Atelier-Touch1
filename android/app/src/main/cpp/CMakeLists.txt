cmake_minimum_required(VERSION 3.22.1)
project(atelier_native LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_library(atelier_native SHARED
    atelier_engine.cpp
    atelier_fx.cpp
    atelier_studio_ext.cpp
    atelier_watercolor_sim.cpp
    atelier_abr_codec.cpp
    native_platform.cpp
    jni_surface_bridge.cpp
)

target_include_directories(atelier_native PRIVATE
    ${CMAKE_CURRENT_SOURCE_DIR}
)

target_compile_options(atelier_native PRIVATE
    -Wall
    -Wextra
    -Wno-unused-parameter
    -fvisibility=hidden
    -ffast-math
    $<$<CONFIG:Release>:-O3 -DNDEBUG>
    $<$<CONFIG:Debug>:-O2 -g>
)

# Ensure 16 KB ELF page alignment for modern Android 15+ devices
target_link_options(atelier_native PRIVATE
    -Wl,-z,max-page-size=16384
)

find_library(android-lib android)
find_library(log-lib log)
find_library(gles3-lib GLESv3)
find_library(egl-lib EGL)
find_library(jnigraphics-lib jnigraphics)

target_link_libraries(atelier_native
    ${android-lib}
    ${log-lib}
    ${gles3-lib}
    ${egl-lib}
    ${jnigraphics-lib}
)
