import ActivityKit

struct MealAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    let status: String
    let mealAt: Int
    let meetingAt: Int?
    let travelSeconds: [Int]
    let version: Int
  }

  let planId: String
  let subscriptionId: String
  let proof: String
}
