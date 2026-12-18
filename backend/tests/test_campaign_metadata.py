import pytest

from app.marketing.campaign_metadata import decode_campaign_description, encode_campaign_description


def test_campaign_metadata_round_trips_without_changing_public_description():
    stored = encode_campaign_description(
        "A practical stock-control campaign.",
        "retail_wholesale",
        "Independent retailers and wholesalers in Kiambu",
    )

    assert stored is not None
    assert stored.startswith("[[CLARIOFT_CAMPAIGN_META_V1:")
    assert decode_campaign_description(stored) == {
        "sector": "retail_wholesale",
        "target_audience": "Independent retailers and wholesalers in Kiambu",
        "description": "A practical stock-control campaign.",
    }


def test_legacy_campaign_descriptions_remain_readable():
    assert decode_campaign_description("Existing campaign notes") == {
        "sector": None,
        "target_audience": None,
        "description": "Existing campaign notes",
    }


def test_empty_campaign_metadata_keeps_legacy_description_format():
    assert encode_campaign_description("Plain description") == "Plain description"
    assert decode_campaign_description(None) == {
        "sector": None,
        "target_audience": None,
        "description": None,
    }


@pytest.mark.parametrize("sector", ["unknown", "retail", "clinic"])
def test_unknown_sector_is_rejected(sector):
    with pytest.raises(ValueError, match="Unsupported campaign sector"):
        encode_campaign_description(None, sector, None)


def test_target_audience_length_is_validated():
    with pytest.raises(ValueError, match="120 characters"):
        encode_campaign_description(None, "healthcare", "x" * 121)


def test_metadata_and_description_must_fit_existing_storage_limit():
    with pytest.raises(ValueError, match="500-character storage limit"):
        encode_campaign_description("x" * 450, "retail_wholesale", "Independent shops")
