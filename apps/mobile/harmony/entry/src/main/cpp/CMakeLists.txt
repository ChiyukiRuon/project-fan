cmake_minimum_required(VERSION 3.13)
project(fan)
set(RNOH_APP_DIR "${CMAKE_CURRENT_SOURCE_DIR}")
set(NODE_MODULES "${RNOH_APP_DIR}/../../../../node_modules")
set(OH_MODULES "${RNOH_APP_DIR}/../../../../oh_modules")
set(RNOH_CPP_DIR "${OH_MODULES}/@rnoh/react-native-openharmony/include")
include("${RNOH_CPP_DIR}/react-native-harmony.cmake")

foreach(lib worklets reanimated safe-area-context svg gesture-handler)
    add_subdirectory("${OH_MODULES}/@react-native-ohos/react-native-${lib}/src/main/cpp" ${lib})
endforeach()

add_library(rnoh_app SHARED PackageProvider.cpp "${RNOH_CPP_DIR}/RNOHAppNapiBridge.cpp")
target_link_libraries(rnoh_app PUBLIC rnoh rnoh_worklets rnoh_reanimated rnoh_safe_area rnoh_svg rnoh_gesture_handler)
