import ExpoModulesCore
import MapKit
import UIKit

/// One Apple Maps point of interest, as returned to JavaScript.
struct ApplePlace: Record {
  @Field var id: String = ""
  @Field var name: String = ""
  @Field var latitude: Double = 0
  @Field var longitude: Double = 0
  @Field var address: String? = nil
  @Field var category: String? = nil
  @Field var phone: String? = nil
  @Field var website: String? = nil
}

/// Apple Maps search and place card. On-device MapKit use is free and needs no key.
/// The place card (photos, hours, ratings where Apple has them) needs iOS 18.
public class ApplePlaceCardModule: Module {
  private var cardDelegate: AnyObject?

  public func definition() -> ModuleDefinition {
    Name("ApplePlaceCard")

    Function("isSupported") { () -> Bool in
      if #available(iOS 18.0, *) { return true }
      return false
    }

    AsyncFunction("search") { (query: String, latitude: Double?, longitude: Double?, radiusMeters: Double?) async throws -> [ApplePlace] in
      let request = MKLocalSearch.Request()
      request.naturalLanguageQuery = query
      request.resultTypes = .pointOfInterest
      if let latitude, let longitude {
        let span = (radiusMeters ?? 5000) * 2
        request.region = MKCoordinateRegion(
          center: CLLocationCoordinate2D(latitude: latitude, longitude: longitude),
          latitudinalMeters: span,
          longitudinalMeters: span
        )
      }
      let response = try await MKLocalSearch(request: request).start()
      return response.mapItems.compactMap { item in
        var place = ApplePlace()
        guard #available(iOS 18.0, *), let id = item.identifier?.rawValue else { return nil }
        place.id = id
        place.name = item.name ?? ""
        let coordinate = ApplePlaceCardModule.coordinate(of: item)
        place.latitude = coordinate.latitude
        place.longitude = coordinate.longitude
        place.address = ApplePlaceCardModule.address(of: item)
        place.category = item.pointOfInterestCategory?.rawValue
        place.phone = item.phoneNumber
        place.website = item.url?.absoluteString
        return place
      }
    }

    AsyncFunction("present") { (placeId: String) async throws in
      guard #available(iOS 18.0, *) else {
        throw Exception(name: "Unsupported", description: "The Apple place card needs iOS 18 or later.")
      }
      guard let identifier = MKMapItem.Identifier(rawValue: placeId) else {
        throw Exception(name: "BadPlace", description: "Not an Apple Maps place id.")
      }
      let item = try await MKMapItemRequest(mapItemIdentifier: identifier).mapItem
      await MainActor.run {
        let card = MKMapItemDetailViewController(mapItem: item)
        let delegate = CardDelegate()
        card.delegate = delegate
        self.cardDelegate = delegate
        card.modalPresentationStyle = .pageSheet
        if let sheet = card.sheetPresentationController {
          sheet.detents = [.medium(), .large()]
          sheet.prefersGrabberVisible = true
        }
        ApplePlaceCardModule.topViewController()?.present(card, animated: true)
      }
    }

    // Travel time between two points with Apple's directions (MKDirections). Free, no key.
    // mode: "walking", "automobile" or "transit". Resolves nil when Apple has no route.
    AsyncFunction("eta") { (fromLat: Double, fromLng: Double, toLat: Double, toLng: Double, mode: String) async throws -> [String: Double]? in
      let request = MKDirections.Request()
      request.source = MKMapItem(placemark: MKPlacemark(coordinate: CLLocationCoordinate2D(latitude: fromLat, longitude: fromLng)))
      request.destination = MKMapItem(placemark: MKPlacemark(coordinate: CLLocationCoordinate2D(latitude: toLat, longitude: toLng)))
      switch mode {
      case "walking": request.transportType = .walking
      case "transit": request.transportType = .transit
      default: request.transportType = .automobile
      }
      do {
        let eta = try await MKDirections(request: request).calculateETA()
        return ["seconds": eta.expectedTravelTime, "meters": eta.distance]
      } catch {
        return nil
      }
    }

    // Apple's street-level imagery (Look Around) at the place. Free, no key.
    // Resolves false when Apple has no imagery there.
    AsyncFunction("lookAround") { (placeId: String) async throws -> Bool in
      guard #available(iOS 18.0, *) else { return false }
      guard let identifier = MKMapItem.Identifier(rawValue: placeId) else {
        throw Exception(name: "BadPlace", description: "Not an Apple Maps place id.")
      }
      let item = try await MKMapItemRequest(mapItemIdentifier: identifier).mapItem
      guard let scene = try await MKLookAroundSceneRequest(mapItem: item).scene else { return false }
      await MainActor.run {
        let viewer = MKLookAroundViewController(scene: scene)
        viewer.modalPresentationStyle = .pageSheet
        if let sheet = viewer.sheetPresentationController {
          sheet.detents = [.medium(), .large()]
          sheet.prefersGrabberVisible = true
        }
        ApplePlaceCardModule.topViewController()?.present(viewer, animated: true)
      }
      return true
    }
  }

  private static func coordinate(of item: MKMapItem) -> CLLocationCoordinate2D {
    if #available(iOS 26.0, *) { return item.location.coordinate }
    return item.placemark.coordinate
  }

  private static func address(of item: MKMapItem) -> String? {
    if #available(iOS 26.0, *) { return item.address?.shortAddress ?? item.address?.fullAddress }
    return item.placemark.title
  }

  @MainActor
  private static func topViewController() -> UIViewController? {
    let window = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap { $0.windows }
      .first { $0.isKeyWindow }
    var top = window?.rootViewController
    while let presented = top?.presentedViewController { top = presented }
    return top
  }
}

@available(iOS 18.0, *)
private final class CardDelegate: NSObject, MKMapItemDetailViewControllerDelegate {
  func mapItemDetailViewControllerDidFinish(_ detailViewController: MKMapItemDetailViewController) {
    detailViewController.dismiss(animated: true)
  }
}
