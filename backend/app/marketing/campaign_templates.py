"""Reusable Clarioft sector campaign starter templates."""
from copy import deepcopy

CAMPAIGN_TEMPLATES = [
    {
        "id": "retail_wholesale_stock_control",
        "name": "Retail & wholesale stock control",
        "sector": "retail_wholesale",
        "target_audience": "Retail shop owners, supermarket managers, wholesalers and distributors",
        "objective": "Generate qualified enquiries for verified retail and wholesale workflow solutions.",
        "problem_angles": ["Stock visibility", "Purchasing discipline", "Sales records and reporting", "Bulk inventory movement"],
        "formats": ["educational_post", "carousel", "product_demo_video", "lead_generation_post"],
        "platforms": ["Facebook", "Instagram", "LinkedIn", "TikTok"],
    },
    {
        "id": "healthcare_operations",
        "name": "Clinic & healthcare operations",
        "sector": "healthcare",
        "target_audience": "Clinic administrators, practice owners and healthcare suppliers",
        "objective": "Start conversations about verified administrative and operational software needs.",
        "problem_angles": ["Administrative workload", "Appointment coordination", "Billing workflows", "Inventory visibility where applicable"],
        "formats": ["educational_post", "carousel", "workflow_explainer"],
        "platforms": ["Facebook", "Instagram", "LinkedIn", "TikTok"],
    },
    {
        "id": "education_administration",
        "name": "School & education administration",
        "sector": "education",
        "target_audience": "School owners, administrators and education managers",
        "objective": "Explore practical digital administration needs without promising unsupported school-management features.",
        "problem_angles": ["Administrative duplication", "Information organisation", "Fee and record workflows", "Parent communication processes"],
        "formats": ["educational_post", "carousel", "workflow_explainer"],
        "platforms": ["Facebook", "Instagram", "LinkedIn", "TikTok"],
    },
    {
        "id": "hardware_inventory",
        "name": "Hardware & building supplies",
        "sector": "hardware",
        "target_audience": "Hardware shop owners and building-material suppliers",
        "objective": "Generate conversations about inventory, purchasing and sales workflow needs.",
        "problem_angles": ["Large product catalogues", "Stock movement", "Supplier purchasing", "Pricing and sales visibility"],
        "formats": ["educational_post", "carousel", "product_demo_video"],
        "platforms": ["Facebook", "Instagram", "LinkedIn", "TikTok"],
    },
    {
        "id": "agrovet_operations",
        "name": "Agrovet & agricultural suppliers",
        "sector": "agriculture",
        "target_audience": "Agrovet owners and agricultural input suppliers",
        "objective": "Explore relevant stock and supplier workflow needs.",
        "problem_angles": ["Product availability", "Supplier management", "Stock records", "Sales reporting"],
        "formats": ["educational_post", "carousel", "product_demo_video"],
        "platforms": ["Facebook", "Instagram", "LinkedIn", "TikTok"],
    },
    {
        "id": "professional_services",
        "name": "Professional services",
        "sector": "professional_services",
        "target_audience": "Professional firms, agencies and service-business owners",
        "objective": "Generate enquiries for verified website, automation and custom-software services.",
        "problem_angles": ["Manual workflows", "Online presence", "Information handoffs", "Reporting and visibility"],
        "formats": ["educational_post", "case_problem_post", "service_explainer"],
        "platforms": ["Facebook", "Instagram", "LinkedIn", "TikTok"],
    },
    {
        "id": "general_sme_digital",
        "name": "Growing SME digital foundations",
        "sector": "general_sme",
        "target_audience": "Owners and managers of growing small and medium businesses",
        "objective": "Start needs-discovery conversations around practical business technology.",
        "problem_angles": ["Disconnected tools", "Manual administration", "Limited business visibility", "Customer enquiry handling"],
        "formats": ["educational_post", "carousel", "service_explainer"],
        "platforms": ["Facebook", "Instagram", "LinkedIn", "TikTok"],
    },
]


def list_campaign_templates():
    return deepcopy(CAMPAIGN_TEMPLATES)
