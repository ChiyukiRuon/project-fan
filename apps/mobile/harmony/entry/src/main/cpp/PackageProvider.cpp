#include "RNOH/PackageProvider.h"
#include "RNOH/ArkTSTurboModule.h"
#include "generated/RNOHGeneratedPackage.h"
#include "ReanimatedWorkletPackage.h"
#include "ReanimatedPackage.h"
#include "RnohReactNativeHarmonyGestureHandlerPackage.h"
#include "SafeAreaViewPackage.h"
#include "SVGPackage.h"

namespace rnoh {
class FanDevice : public ArkTSTurboModule {
 public:
    FanDevice(Context ctx, const std::string& name) : ArkTSTurboModule(ctx, name) {
        methodMap_ = {
            ARK_METHOD_METADATA(hasMapKey, 0),
            ARK_METHOD_METADATA(offsetMinutes, 2),
            ARK_ASYNC_METHOD_METADATA(readSecret, 1),
            ARK_ASYNC_METHOD_METADATA(writeSecret, 2),
            ARK_ASYNC_METHOD_METADATA(deleteSecret, 1),
            ARK_ASYNC_METHOD_METADATA(position, 0),
            ARK_ASYNC_METHOD_METADATA(copyText, 2),
            ARK_ASYNC_METHOD_METADATA(pickAvatar, 0),
            ARK_ASYNC_METHOD_METADATA(pickPlanPhotos, 0),
            ARK_ASYNC_METHOD_METADATA(preparePlanPhoto, 1),
            ARK_ASYNC_METHOD_METADATA(releasePlanPhoto, 1),
            ARK_ASYNC_METHOD_METADATA(savePlanPhoto, 1),
            ARK_ASYNC_METHOD_METADATA(cropAvatar, 5),
            ARK_ASYNC_METHOD_METADATA(openCalendarEvent, 1),
            ARK_ASYNC_METHOD_METADATA(pickTime, 2),
        };
    }
};

class FanPush : public ArkTSTurboModule {
 public:
    FanPush(Context ctx, const std::string& name) : ArkTSTurboModule(ctx, name) {
        methodMap_ = {
            ARK_ASYNC_METHOD_METADATA(registration, 2),
            ARK_ASYNC_METHOD_METADATA(takePlan, 0),
            ARK_ASYNC_METHOD_METADATA(stop, 1),
        };
    }
};

class FanModuleFactory : public TurboModuleFactoryDelegate {
 public:
    SharedTurboModule createTurboModule(Context ctx, const std::string& name) const override {
        if (name == "FanDevice") return std::make_shared<FanDevice>(ctx, name);
        if (name == "FanPush") return std::make_shared<FanPush>(ctx, name);
        return nullptr;
    }
};

class FanPackage : public Package {
 public:
    using Package::Package;

    std::unique_ptr<TurboModuleFactoryDelegate> createTurboModuleFactoryDelegate() override {
        return std::make_unique<FanModuleFactory>();
    }
};

std::vector<std::shared_ptr<Package>> PackageProvider::getPackages(Package::Context ctx) {
    return {
        std::make_shared<RNOHGeneratedPackage>(ctx),
        std::make_shared<ReanimatedWorkletPackage>(ctx),
        std::make_shared<ReanimatedPackage>(ctx),
        std::make_shared<RnohReactNativeHarmonyGestureHandlerPackage>(ctx),
        std::make_shared<SafeAreaViewPackage>(ctx),
        std::make_shared<SVGPackage>(ctx),
        std::make_shared<FanPackage>(ctx),
    };
}
}
