"""Request schemas (pydantic) for the ML service endpoints."""
from typing import Dict, List, Optional

from pydantic import BaseModel, Field


class CancellationRequest(BaseModel):
    bookings: List[Dict] = Field(..., min_length=1, max_length=500, description="Bookings in the D1 feature schema")


class AdrRequest(BaseModel):
    items: List[Dict] = Field(..., min_length=1, max_length=500)


class SeasonalIndexRequest(BaseModel):
    months: List[int] = Field(..., min_length=1, max_length=24)
    hotel: str = "City Hotel"


class WeekValue(BaseModel):
    week_start: str
    arrivals: float = Field(..., ge=0)


class DemandRequest(BaseModel):
    history: List[WeekValue] = Field(..., min_length=8)
    horizon: int = Field(12, ge=1, le=26)


class ReviewIn(BaseModel):
    id: str
    text: str = Field(..., min_length=1, max_length=20000)
    rating: Optional[int] = Field(None, ge=1, le=5)


class ReviewAnalyzeRequest(BaseModel):
    reviews: List[ReviewIn] = Field(..., min_length=1, max_length=500)


class NightState(BaseModel):
    date: str
    days_before: int = Field(..., ge=0)
    remaining_units: int = Field(..., ge=0)
    total_units: int = Field(..., ge=1)
    occupancy_rate: float = Field(..., ge=0, le=1)
    is_weekend: bool = False
    is_holiday: bool = False


class PricingRequest(BaseModel):
    nights: List[NightState] = Field(..., min_length=1, max_length=60)


class GreenHotel(BaseModel):
    id: str
    green_information: Dict = {}
    amenities: List[str] = []
    transit_distance_km: Optional[float] = None
    park_distance_km: Optional[float] = None
    pois_within_1km: int = 0
    review_count: int = 0
    eco_mentions: int = 0
    eco_positive_mentions: int = 0


class GreenRequest(BaseModel):
    hotels: List[GreenHotel] = Field(..., min_length=1, max_length=1000)


class RecommendHotel(BaseModel):
    id: str
    name: str
    description: str = ""
    neighbourhood: str = ""
    amenities: List[str] = []
    room_types: List[str] = []
    min_price: Optional[float] = None
    max_price: Optional[float] = None
    max_capacity: Optional[int] = None
    star_rating: Optional[int] = None
    avg_rating: Optional[float] = None
    green_score: Optional[float] = None
    aspect_scores: Dict[str, float] = {}


class Rating(BaseModel):
    user_id: str
    hotel_id: str
    rating: float = Field(..., ge=1, le=5)


class RecommendRequest(BaseModel):
    user_id: str
    preferences: Dict = {}
    hotels: List[RecommendHotel]
    ratings: List[Rating] = []
    top_k: int = Field(10, ge=1, le=100)
