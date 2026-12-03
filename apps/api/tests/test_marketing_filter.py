from app.models.entities import EmailClassification
from app.services.extraction import classify_email

PROMO = [
    ("Deals for your next stay in Vienna", "Booking.com\nSave 20% on hotels. Book now. Unsubscribe"),
    ("Genius members get 15% off", "Booking.com Genius. Check-in dates are flexible. Unsubscribe"),
    ("Hotels in Paris you may like", "Booking.com\nRecommended stays. Check-in 12 Mar. View in browser"),
    ("How was your stay?", "Booking.com\nPlease rate your stay at Hotel Sacher."),
    ("Complete your booking", "Booking.com\nYou were looking at Hotel Sacher, 12 Mar 2099."),
    ("Free cancellation on stays in Rome", "Booking.com offers free cancellation on many properties."),
]


def test_promotions_from_booking_sites_are_ignored():
    for subject, body in PROMO:
        assert classify_email(subject, body) == EmailClassification.ignored, subject


def test_real_stay_confirmation_and_cancellation_still_count():
    body = "Booking.com\nConfirmation number: 4821937\nCheck-in Fri, Mar 12, 2099\nTotal Price\n€320.00"
    assert classify_email("Your booking in Vienna is confirmed", body) == EmailClassification.confirmation
    assert (
        classify_email("Your booking has been cancelled", "Booking.com\nBooking number: 4821937\nYour booking was cancelled.")
        == EmailClassification.cancellation
    )
