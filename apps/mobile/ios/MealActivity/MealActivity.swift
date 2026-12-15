import ActivityKit
import SwiftUI
import WidgetKit

@main
struct MealActivity: Widget {
  private let leaf = Color(red: 0.1, green: 0.53, blue: 0.33)

  private func link(_ context: ActivityViewContext<MealAttributes>) -> URL? {
    URL(string: "top.chiyukiruon.fan://plan/\(context.attributes.planId)")
  }

  private func target(_ state: MealAttributes.ContentState) -> Date {
    Date(timeIntervalSince1970: TimeInterval(state.meetingAt ?? state.mealAt))
  }

  private func title(_ state: MealAttributes.ContentState) -> String {
    state.meetingAt == nil ? "距离用餐" : "距离集合"
  }

  private func travel(_ state: MealAttributes.ContentState) -> String {
    if state.travelSeconds.isEmpty { return "点按查看饭局安排" }
    return "预计行程 " + state.travelSeconds.map { String(($0 + 59) / 60) }.joined(separator: "、") + " 分钟"
  }

  @ViewBuilder
  private func countdown(_ context: ActivityViewContext<MealAttributes>) -> some View {
    let end = target(context.state)
    let now = Date.now
    if context.isStale || context.state.status != "confirmed" {
      Text("已结束")
    } else if end <= now {
      Text(end, style: .time)
    } else {
      Text(timerInterval: now...end, countsDown: true)
        .monospacedDigit()
        .multilineTextAlignment(.trailing)
    }
  }

  var body: some WidgetConfiguration {
    ActivityConfiguration(for: MealAttributes.self) { context in
      VStack(alignment: .leading, spacing: 8) {
        HStack {
          Label("饭计划", systemImage: "fork.knife").font(.headline).foregroundStyle(leaf)
          Spacer()
          Text(title(context.state)).font(.subheadline)
          countdown(context).font(.title2.bold()).frame(width: 113, alignment: .trailing)
        }
        HStack {
          Text(travel(context.state)).lineLimit(1)
          Spacer()
          Text("用餐 \(Date(timeIntervalSince1970: Double(context.state.mealAt)), style: .time)")
        }.font(.subheadline).foregroundStyle(.secondary)
      }.padding().widgetURL(link(context))
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Label("饭计划", systemImage: "fork.knife").foregroundStyle(.mint)
        }
        DynamicIslandExpandedRegion(.trailing) {
          countdown(context).font(.headline).frame(width: 96)
        }
        DynamicIslandExpandedRegion(.bottom) {
          HStack {
            Text(travel(context.state)).lineLimit(1)
            Spacer()
            Text(title(context.state))
          }.font(.caption).foregroundStyle(.secondary)
        }
      } compactLeading: {
        Image(systemName: "fork.knife").foregroundStyle(.mint)
      } compactTrailing: {
        countdown(context).font(.caption).frame(width: 60)
      } minimal: {
        Image(systemName: "fork.knife").foregroundStyle(.mint)
      }
      .widgetURL(link(context))
    }
  }
}
