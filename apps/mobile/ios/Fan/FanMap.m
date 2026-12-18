#import <React/RCTViewManager.h>
#if !TARGET_OS_SIMULATOR
#import <AMapFoundationKit/AMapFoundationKit.h>
#import <MAMapKit/MAMapKit.h>

@interface FanMapView : MAMapView <MAMapViewDelegate>
@property(nonatomic, copy) RCTDirectEventBlock onMapEvent;
@property(nonatomic, copy) NSDictionary *scene;
@end

@implementation FanMapView
- (void)layoutSubviews
{
  [super layoutSubviews];
  // 跟随窗口安全区，避开状态栏和右侧的路线取景按钮。
  if (!self.window) return;
  CGRect safe = [self convertRect:self.window.safeAreaLayoutGuide.layoutFrame fromView:self.window];
  CGPoint origin = CGPointMake(MAX(0, CGRectGetMinX(safe)) + 16, MAX(0, CGRectGetMinY(safe)) + 12);
  if (!CGPointEqualToPoint(self.compassOrigin, origin)) self.compassOrigin = origin;
}
- (void)setScene:(NSDictionary *)scene
{
  if (!scene || [_scene isEqual:scene]) return;
  _scene = [scene copy];
  [self removeAnnotations:self.annotations];
  [self removeOverlays:self.overlays];
  for (NSDictionary *line in scene[@"lines"]) {
    NSArray<NSNumber *> *points = line[@"points"];
    NSUInteger count = points.count / 2;
    if (count < 2) continue;
    NSMutableData *buffer = [NSMutableData dataWithLength:sizeof(CLLocationCoordinate2D) * count];
    CLLocationCoordinate2D *coords = buffer.mutableBytes;
    for (NSUInteger i = 0; i < count; i++) {
      coords[i] = CLLocationCoordinate2DMake(points[i * 2 + 1].doubleValue, points[i * 2].doubleValue);
    }
    MAPolyline *path = [MAPolyline polylineWithCoordinates:coords count:count];
    path.title = [line[@"active"] boolValue] ? @"selected" : @"other";
    [self addOverlay:path];
  }
  for (NSDictionary *item in scene[@"pins"]) {
    MAPointAnnotation *pin = [MAPointAnnotation new];
    pin.coordinate = CLLocationCoordinate2DMake([item[@"latitude"] doubleValue], [item[@"longitude"] doubleValue]);
    pin.title = [item[@"index"] stringValue];
    pin.subtitle = [item[@"active"] boolValue] ? @"selected" : @"other";
    [self addAnnotation:pin];
  }
  [self setZoomLevel:[scene[@"zoom"] doubleValue] animated:NO];
  [self setCenterCoordinate:CLLocationCoordinate2DMake([scene[@"latitude"] doubleValue],
                                                      [scene[@"longitude"] doubleValue]) animated:NO];
}
- (MAOverlayRenderer *)mapView:(MAMapView *)mapView rendererForOverlay:(id<MAOverlay>)overlay
{
  if (![overlay isKindOfClass:MAPolyline.class]) return nil;
  MAPolyline *path = (MAPolyline *)overlay;
  MAPolylineRenderer *renderer = [[MAPolylineRenderer alloc] initWithPolyline:path];
  BOOL active = [path.title isEqualToString:@"selected"];
  renderer.strokeColor = active ? [UIColor colorWithRed:36/255.0 green:116/255.0 blue:78/255.0 alpha:1]
                                : [UIColor colorWithRed:102/255.0 green:116/255.0 blue:107/255.0 alpha:0.67];
  renderer.lineWidth = active ? 6 : 4;
  return renderer;
}
- (void)emit:(NSString *)kind point:(CLLocationCoordinate2D)point
{
  if (self.onMapEvent) self.onMapEvent(@{@"kind": kind, @"longitude": @(point.longitude), @"latitude": @(point.latitude)});
}
- (void)mapView:(MAMapView *)mapView didSingleTappedAtCoordinate:(CLLocationCoordinate2D)point
{
  [self emit:@"pick" point:point];
}
- (void)mapView:(MAMapView *)mapView regionDidChangeAnimated:(BOOL)animated
{
  [self emit:@"move" point:self.centerCoordinate];
}
- (MAAnnotationView *)mapView:(MAMapView *)mapView viewForAnnotation:(id<MAAnnotation>)annotation
{
  if (![annotation isKindOfClass:MAPointAnnotation.class]) return nil;
  MAPinAnnotationView *pin = (MAPinAnnotationView *)[mapView dequeueReusableAnnotationViewWithIdentifier:@"place"];
  if (!pin) pin = [[MAPinAnnotationView alloc] initWithAnnotation:annotation reuseIdentifier:@"place"];
  pin.annotation = annotation;
  pin.pinColor = [annotation.subtitle isEqualToString:@"selected"] ? MAPinAnnotationColorGreen : MAPinAnnotationColorRed;
  return pin;
}
- (void)mapView:(MAMapView *)mapView didSelectAnnotationView:(MAAnnotationView *)view
{
  if (self.onMapEvent && view.annotation.title) {
    self.onMapEvent(@{@"kind": @"select", @"index": @([view.annotation.title integerValue])});
    [self deselectAnnotation:view.annotation animated:NO];
  }
}
- (void)mapViewDidFinishLoadingMap:(MAMapView *)mapView
{
  [self emit:@"ready" point:self.centerCoordinate];
}
- (void)mapViewDidFailLoadingMap:(MAMapView *)mapView withError:(NSError *)error
{
  [self emit:@"error" point:self.centerCoordinate];
}
@end

@interface FanMapManager : RCTViewManager
@end

@implementation FanMapManager
RCT_EXPORT_MODULE(FanMap)
RCT_EXPORT_VIEW_PROPERTY(onMapEvent, RCTDirectEventBlock)
RCT_EXPORT_VIEW_PROPERTY(scene, NSDictionary)

- (UIView *)view
{
  // 用户确认当前版本的隐私政策后，才会挂载地图视图。
  [MAMapView updatePrivacyShow:AMapPrivacyShowStatusDidShow privacyInfo:AMapPrivacyInfoStatusDidContain];
  [MAMapView updatePrivacyAgree:AMapPrivacyAgreeStatusDidAgree];
  NSString *path = [NSBundle.mainBundle pathForResource:@"FanMapKey" ofType:@"txt"];
  [AMapServices sharedServices].apiKey = [NSString stringWithContentsOfFile:path encoding:NSUTF8StringEncoding error:nil];
  FanMapView *map = [FanMapView new];
  map.delegate = map;
  return map;
}
@end
#endif
