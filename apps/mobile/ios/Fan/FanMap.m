#import <React/RCTViewManager.h>
#if !TARGET_OS_SIMULATOR
#import <AMapFoundationKit/AMapFoundationKit.h>
#import <MAMapKit/MAMapKit.h>

@interface FanMapView : MAMapView <MAMapViewDelegate>
@property(nonatomic, copy) RCTDirectEventBlock onMapEvent;
@property(nonatomic, copy) NSDictionary *scene;
@end

@implementation FanMapView
- (void)setScene:(NSDictionary *)scene
{
  if (!scene || [_scene isEqual:scene]) return;
  _scene = [scene copy];
  [self removeAnnotations:self.annotations];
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
  // Only mounted after the user accepts the SDK notice.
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
