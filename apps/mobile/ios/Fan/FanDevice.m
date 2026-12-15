#import <CoreLocation/CoreLocation.h>
#import <React/RCTBridgeModule.h>
#import <UIKit/UIKit.h>

@interface FanDevice : NSObject <RCTBridgeModule, CLLocationManagerDelegate>
@property(nonatomic, strong) CLLocationManager *location;
@property(nonatomic, copy) RCTPromiseResolveBlock pending;
@end

@implementation FanDevice
RCT_EXPORT_MODULE()

+ (BOOL)requiresMainQueueSetup { return NO; }

- (NSDictionary *)constantsToExport
{
#if TARGET_OS_SIMULATOR
  return @{@"hasMap": @NO};
#else
  NSString *path = [NSBundle.mainBundle pathForResource:@"FanMapKey" ofType:@"txt"];
  return @{@"hasMap": @([NSString stringWithContentsOfFile:path encoding:NSUTF8StringEncoding error:nil].length > 0)};
#endif
}

- (dispatch_queue_t)methodQueue
{
  return dispatch_get_main_queue();
}

RCT_EXPORT_METHOD(copyText:(NSString *)value sensitive:(BOOL)sensitive
                  resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
{
  NSDictionary *options = sensitive ? @{
    UIPasteboardOptionLocalOnly: @YES,
    UIPasteboardOptionExpirationDate: [NSDate dateWithTimeIntervalSinceNow:120]
  } : @{};
  [UIPasteboard.generalPasteboard setItems:@[@{@"public.utf8-plain-text": value}] options:options];
  resolve(nil);
}

- (void)finish:(CLLocationManager *)manager point:(NSDictionary *)point
{
  if (manager != self.location || !self.pending) return;
  manager.delegate = nil;
  [manager stopUpdatingLocation];
  self.location = nil;
  self.pending(point);
  self.pending = nil;
}

RCT_EXPORT_METHOD(position:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
{
  [self finish:self.location point:nil];
  CLLocationManager *manager = [CLLocationManager new];
  self.pending = resolve;
  self.location = manager;
  manager.desiredAccuracy = kCLLocationAccuracyHundredMeters;
  manager.delegate = self;
  if (manager.authorizationStatus == kCLAuthorizationStatusNotDetermined) {
    [manager requestWhenInUseAuthorization];
  }
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 12 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
    [self finish:manager point:nil];
  });
}

- (void)locationManagerDidChangeAuthorization:(CLLocationManager *)manager
{
  if (manager != self.location) return;
  switch (manager.authorizationStatus) {
    case kCLAuthorizationStatusAuthorizedWhenInUse:
    case kCLAuthorizationStatusAuthorizedAlways:
      [manager requestLocation];
      break;
    case kCLAuthorizationStatusNotDetermined:
      break;
    default:
      [self finish:manager point:nil];
  }
}

- (void)locationManager:(CLLocationManager *)manager didUpdateLocations:(NSArray<CLLocation *> *)locations
{
  CLLocation *point = locations.lastObject;
  if (!point || point.horizontalAccuracy < 0) {
    [self finish:manager point:nil];
    return;
  }
  [self finish:manager point:@{@"latitude": @(point.coordinate.latitude),
                               @"longitude": @(point.coordinate.longitude)}];
}

- (void)locationManager:(CLLocationManager *)manager didFailWithError:(NSError *)error
{
  [self finish:manager point:nil];
}
@end
