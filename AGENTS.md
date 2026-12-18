- All components **MUST** either use HeroUI directly or be built as wrappers around it; custom components are prohibited without authorization.
- The project currently has a online test environment; however, when modifications are required, the optimal changes should be implemented directly—without regard for migration costs—followed by the development of a migration plan.
- Keep Xcode signing team settings (`DEVELOPMENT_TEAM` and `DevelopmentTeam`) local. When committing other Xcode project changes, exclude team settings from the staged diff and preserve them in the working tree.
- The build number should be incremented before each build.
- **Loading states MUST NOT cause layout shift or page flicker**:
  - Scope loading/busy states to the specific control or section being updated; do not disable an entire dialog or page (`<Fieldset disabled={busy}>` / global `busy`) for isolated toggle or inline actions.
  - Delay transient loading indicators (e.g., `useDelayedFlag`, ~150 ms) so fast requests do not flash a spinner or disabled opacity.
  - Reserve fixed dimensions matching the final control for loading placeholders, and prefer caching last-known data (stale-while-revalidate) when reopening panels or dialogs to avoid empty-to-loaded height jumps.


# Documents
- HeroUI: https://heroui.com/en/docs/react/getting-started/llms-txt or use HeroUI MCP, if it exists.
- HeroUI Native: https://heroui.com/en/docs/native/getting-started/llms-txt or use HeroUI Native MCP, if it exists.
- 高德地图: https://lbs.amap.com/api
- 和风天气: https://dev.qweather.com/docs/
