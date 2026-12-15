#import <AuthenticationServices/AuthenticationServices.h>
#import <React/RCTBridgeModule.h>
#import <React/RCTUtils.h>

@interface FanAuthBrowser : NSObject <RCTBridgeModule, ASWebAuthenticationPresentationContextProviding>
@property(nonatomic, strong) ASWebAuthenticationSession *session;
@property(nonatomic, weak) UIWindow *anchor;
@end

@implementation FanAuthBrowser

RCT_EXPORT_MODULE()

- (dispatch_queue_t)methodQueue
{
  return dispatch_get_main_queue();
}

- (ASPresentationAnchor)presentationAnchorForWebAuthenticationSession:(ASWebAuthenticationSession *)session
{
  return self.anchor;
}

RCT_EXPORT_METHOD(open:(NSString *)address
                  callbackScheme:(NSString *)scheme
                  resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)
{
  NSURL *url = [NSURL URLWithString:address];
  self.anchor = RCTKeyWindow();
  if (!self.anchor || self.session || !url || !scheme.length) {
    reject(@"auth_unavailable", @"无法打开登录窗口", nil);
    return;
  }

  ASWebAuthenticationSessionCallback *callback =
      [ASWebAuthenticationSessionCallback callbackWithCustomScheme:scheme];
  __weak typeof(self) weakSelf = self;
  self.session = [[ASWebAuthenticationSession alloc]
      initWithURL:url
         callback:callback
      completionHandler:^(NSURL *result, NSError *error) {
        weakSelf.session = nil;
        if ([error.domain isEqualToString:ASWebAuthenticationSessionErrorDomain] &&
            error.code == ASWebAuthenticationSessionErrorCodeCanceledLogin) {
          resolve(nil);
        } else if (error || !result) {
          reject(@"auth_failed", @"登录未完成", error);
        } else {
          resolve(result.absoluteString);
        }
      }];
  self.session.presentationContextProvider = self;
  if (![self.session start]) {
    self.session = nil;
    reject(@"auth_unavailable", @"无法启动登录窗口", nil);
  }
}

@end
