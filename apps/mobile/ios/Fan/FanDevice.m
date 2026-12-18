#import <CoreLocation/CoreLocation.h>
#import <EventKit/EventKit.h>
#import <EventKitUI/EventKitUI.h>
#import <PhotosUI/PhotosUI.h>
#import <Photos/Photos.h>
#import <ImageIO/ImageIO.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#import <React/RCTBridgeModule.h>
#import <React/RCTUtils.h>
#import <UIKit/UIKit.h>

@interface FanDevice : NSObject <RCTBridgeModule, CLLocationManagerDelegate, EKEventEditViewDelegate, PHPickerViewControllerDelegate>
@property(nonatomic, copy) RCTPromiseResolveBlock imageResolve;
@property(nonatomic, copy) RCTPromiseRejectBlock imageReject;
@property(nonatomic) BOOL pickingOriginal;
@property(nonatomic, strong) NSMutableDictionary<NSString *, NSItemProvider *> *selections;
@property(nonatomic, strong) NSMutableDictionary<NSString *, NSURL *> *photoFiles;
@property(nonatomic, strong) CLLocationManager *location;
@property(nonatomic, copy) RCTPromiseResolveBlock pending;
@end

@implementation FanDevice
RCT_EXPORT_MODULE()

+ (BOOL)requiresMainQueueSetup { return NO; }

- (NSDictionary *)constantsToExport
{
  NSString *host = [NSBundle.mainBundle objectForInfoDictionaryKey:@"FanLocalAPIHost"];
  BOOL hasMap = NO;
#if !TARGET_OS_SIMULATOR
  NSString *path = [NSBundle.mainBundle pathForResource:@"FanMapKey" ofType:@"txt"];
  hasMap = [NSString stringWithContentsOfFile:path encoding:NSUTF8StringEncoding error:nil].length > 0;
#endif
  return @{@"hasMap": @(hasMap), @"localApiHost": host ?: @""};
}

- (dispatch_queue_t)methodQueue
{
  return dispatch_get_main_queue();
}

static NSString *const jpegPrefix = @"data:image/jpeg;base64,";

static UIImage *scaledImage(CGImageSourceRef source, NSInteger side)
{
  if (!source) return nil;
  NSDictionary *options = @{
    (__bridge NSString *)kCGImageSourceCreateThumbnailFromImageAlways: @YES,
    (__bridge NSString *)kCGImageSourceCreateThumbnailWithTransform: @YES,
    (__bridge NSString *)kCGImageSourceThumbnailMaxPixelSize: @(side),
  };
  CGImageRef thumbnail = CGImageSourceCreateThumbnailAtIndex(source, 0, (__bridge CFDictionaryRef)options);
  if (!thumbnail) return nil;
  UIImage *image = [UIImage imageWithCGImage:thumbnail];
  CGImageRelease(thumbnail);
  return image;
}

static NSString *avatarURI(UIImage *image)
{
  NSData *jpeg = UIImageJPEGRepresentation(image, 0.92);
  return jpeg ? [jpegPrefix stringByAppendingString:[jpeg base64EncodedStringWithOptions:0]] : nil;
}

RCT_EXPORT_METHOD(pickAvatar:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
{
  [self pickImage:NO resolve:resolve reject:reject];
}

RCT_EXPORT_METHOD(pickPlanPhotos:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
{
  [self pickImage:YES resolve:resolve reject:reject];
}

RCT_EXPORT_METHOD(savePlanPhoto:(NSString *)url resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
{
  NSURL *source = [NSURL URLWithString:url];
  if (![source.scheme isEqualToString:@"https"] || !source.pathExtension.length) {
    reject(@"image_failed", @"原图地址无效", nil);
    return;
  }
  [PHPhotoLibrary requestAuthorizationForAccessLevel:PHAccessLevelAddOnly handler:^(PHAuthorizationStatus status) {
    if (status != PHAuthorizationStatusAuthorized && status != PHAuthorizationStatusLimited) {
      reject(@"photo_denied", @"请允许饭计划添加照片到相册", nil);
      return;
    }
    NSURLSessionDownloadTask *task = [NSURLSession.sharedSession downloadTaskWithURL:source
        completionHandler:^(NSURL *file, NSURLResponse *response, NSError *error) {
      if (!file || [(NSHTTPURLResponse *)response statusCode] != 200 || ![response.MIMEType hasPrefix:@"image/"]) {
        reject(@"image_failed", @"无法下载原图", error);
        return;
      }
      // 下载回调结束后临时文件会被系统移除，保留到相册写入完成。
      NSURL *copy = [[[NSURL fileURLWithPath:NSTemporaryDirectory()]
          URLByAppendingPathComponent:NSUUID.UUID.UUIDString] URLByAppendingPathExtension:source.pathExtension];
      NSError *moveError = nil;
      if (![NSFileManager.defaultManager moveItemAtURL:file toURL:copy error:&moveError]) {
        reject(@"image_failed", @"无法读取原图", moveError);
        return;
      }
      [PHPhotoLibrary.sharedPhotoLibrary performChanges:^{
        PHAssetCreationRequest *request = [PHAssetCreationRequest creationRequestForAsset];
        [request addResourceWithType:PHAssetResourceTypePhoto fileURL:copy options:nil];
      } completionHandler:^(BOOL success, NSError *saveError) {
        [NSFileManager.defaultManager removeItemAtURL:copy error:nil];
        if (success) resolve(@YES);
        else reject(@"image_failed", @"无法保存到相册", saveError);
      }];
    }];
    [task resume];
  }];
}

RCT_EXPORT_METHOD(releasePlanPhoto:(NSString *)token resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
{
  [self.selections removeObjectForKey:token];
  NSURL *dir = self.photoFiles[token];
  if (dir) {
    [self.photoFiles removeObjectForKey:token];
    [NSFileManager.defaultManager removeItemAtURL:dir error:nil];
  }
  resolve(nil);
}

- (void)pickImage:(BOOL)original resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  UIViewController *presenter = RCTPresentedViewController();
  if (self.imageResolve || !presenter.view.window || presenter.presentedViewController) {
    reject(@"picker_unavailable", @"无法打开相册", nil);
    return;
  }
  PHPickerConfiguration *config = [PHPickerConfiguration new];
  self.pickingOriginal = original;
  if (original) config.preferredAssetRepresentationMode = PHPickerConfigurationAssetRepresentationModeCurrent;
  config.filter = PHPickerFilter.imagesFilter;
  config.selectionLimit = original ? 0 : 1;
  if (original) config.selection = PHPickerConfigurationSelectionOrdered;
  PHPickerViewController *picker = [[PHPickerViewController alloc] initWithConfiguration:config];
  picker.delegate = self;
  self.imageResolve = resolve;
  self.imageReject = reject;
  [presenter presentViewController:picker animated:YES completion:nil];
}

- (void)picker:(PHPickerViewController *)picker didFinishPicking:(NSArray<PHPickerResult *> *)results
{
  BOOL original = self.pickingOriginal;
  RCTPromiseResolveBlock resolve = self.imageResolve;
  RCTPromiseRejectBlock reject = self.imageReject;
  self.imageResolve = nil;
  self.imageReject = nil;
  [picker dismissViewControllerAnimated:YES completion:nil];
  if (original) {
    if (!self.selections) self.selections = [NSMutableDictionary dictionary];
    NSMutableArray *tokens = [NSMutableArray array];
    for (PHPickerResult *result in results) {
      NSString *token = NSUUID.UUID.UUIDString;
      self.selections[token] = result.itemProvider;
      [tokens addObject:token];
    }
    resolve(tokens);
  } else if (results.count) {
    [self readImage:results.firstObject.itemProvider token:nil resolve:resolve reject:reject];
  } else {
    resolve(nil);
  }
}

RCT_EXPORT_METHOD(preparePlanPhoto:(NSString *)token resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
{
  NSItemProvider *provider = self.selections[token];
  [self.selections removeObjectForKey:token];
  if (!provider) {
    reject(@"image_failed", @"无法读取照片", nil);
    return;
  }
  [self readImage:provider token:token resolve:resolve reject:reject];
}

- (void)readImage:(NSItemProvider *)provider token:(NSString *)token resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [provider loadFileRepresentationForTypeIdentifier:UTTypeImage.identifier
      completionHandler:^(NSURL *url, NSError *error) {
    CGImageSourceRef source = url ? CGImageSourceCreateWithURL((__bridge CFURLRef)url, NULL) : NULL;
    UIImage *image = scaledImage(source, 1536);
    UIImage *small = token ? scaledImage(source, 256) : nil;
    if (source) CFRelease(source);
    if (token) {
      // 选图器只保证回调期间可读，上传后一起清理原件副本和两张预览。
      NSFileManager *manager = NSFileManager.defaultManager;
      NSURL *dir = [[NSURL fileURLWithPath:NSTemporaryDirectory()] URLByAppendingPathComponent:NSUUID.UUID.UUIDString];
      NSURL *copy = [dir URLByAppendingPathComponent:@"original"];
      NSURL *preview = [dir URLByAppendingPathComponent:@"preview.jpg"];
      NSURL *thumbnail = [dir URLByAppendingPathComponent:@"thumbnail.jpg"];
      NSError *writeError = nil;
      if (!image || !small ||
          ![manager createDirectoryAtURL:dir withIntermediateDirectories:NO attributes:nil error:&writeError] ||
          ![manager copyItemAtURL:url toURL:copy error:&writeError] ||
          ![UIImageJPEGRepresentation(image, 0.9) writeToURL:preview options:0 error:&writeError] ||
          ![UIImageJPEGRepresentation(small, 0.9) writeToURL:thumbnail options:0 error:&writeError]) {
        [manager removeItemAtURL:dir error:nil];
        reject(@"image_failed", @"无法读取照片", writeError ?: error);
        return;
      }
      dispatch_async(dispatch_get_main_queue(), ^{
        if (!self.photoFiles) self.photoFiles = [NSMutableDictionary dictionary];
        self.photoFiles[token] = dir;
        resolve(@{@"uri": copy.absoluteString, @"preview": preview.absoluteString, @"thumbnail": thumbnail.absoluteString});
      });
      return;
    }
    NSString *uri = image ? avatarURI(image) : nil;
    if (uri) resolve(@{@"uri": uri, @"width": @(image.size.width), @"height": @(image.size.height)});
    else reject(@"image_failed", @"无法读取图片", error);
  }];
}

RCT_EXPORT_METHOD(cropAvatar:(NSString *)uri x:(NSInteger)x y:(NSInteger)y size:(NSInteger)size side:(NSInteger)side
                  resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
{
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    NSData *jpeg = [uri hasPrefix:jpegPrefix] ? [[NSData alloc]
        initWithBase64EncodedString:[uri substringFromIndex:jpegPrefix.length] options:0] : nil;
    UIImage *image = jpeg ? [UIImage imageWithData:jpeg] : nil;
    CGImageRef crop = image ? CGImageCreateWithImageInRect(image.CGImage, CGRectMake(x, y, size, size)) : NULL;
    if (!crop) {
      reject(@"image_failed", @"无法裁剪图片", nil);
      return;
    }
    NSInteger outputSide = MAX(1, MIN(side, size));
    UIGraphicsImageRendererFormat *format = [UIGraphicsImageRendererFormat defaultFormat];
    format.scale = 1;
    UIGraphicsImageRenderer *renderer = [[UIGraphicsImageRenderer alloc]
        initWithSize:CGSizeMake(outputSide, outputSide) format:format];
    UIImage *result = [renderer imageWithActions:^(UIGraphicsImageRendererContext *context) {
      [[UIImage imageWithCGImage:crop] drawInRect:CGRectMake(0, 0, outputSide, outputSide)];
    }];
    CGImageRelease(crop);
    NSString *output = avatarURI(result);
    if (output) resolve(output);
    else reject(@"image_failed", @"无法裁剪图片", nil);
  });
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

RCT_EXPORT_METHOD(openCalendarEvent:(NSDictionary *)details
                  resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
{
  UIViewController *presenter = RCTPresentedViewController();
  if (!presenter.view.window || presenter.presentedViewController ||
      [presenter isKindOfClass:EKEventEditViewController.class]) {
    reject(@"calendar_unavailable", @"无法打开日历", nil);
    return;
  }

  EKEventStore *store = [EKEventStore new];
  EKEvent *event = [EKEvent eventWithEventStore:store];
  event.title = details[@"title"];
  event.location = details[@"location"];
  event.notes = details[@"notes"];
  event.startDate = [NSDate dateWithTimeIntervalSince1970:[details[@"startTime"] doubleValue] / 1000];
  event.endDate = [NSDate dateWithTimeIntervalSince1970:[details[@"endTime"] doubleValue] / 1000];

  EKEventEditViewController *editor = [EKEventEditViewController new];
  editor.eventStore = store;
  editor.event = event;
  editor.editViewDelegate = self;
  [presenter presentViewController:editor animated:YES completion:nil];
  resolve(nil);
}

- (void)eventEditViewController:(EKEventEditViewController *)controller
          didCompleteWithAction:(EKEventEditViewAction)action
{
  [controller dismissViewControllerAnimated:YES completion:nil];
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
