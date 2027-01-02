import logging
from config import get_settings
from langchain_groq import ChatGroq

logger = logging.getLogger(__name__)

settings = get_settings()
groq_key = settings.groq_api_key.strip()

if not settings.groq_configured:
    logger.warning(
        "\n" + "=" * 65 + "\n"
        "[WARNING] GROQ_API_KEY is not set in backend/.env!\n"
        "Please add GROQ_API_KEY to your .env file.\n"
        "Key can be obtained from: https://console.groq.com/keys\n" +
        "=" * 65 + "\n"
    )
    groq_key = "MISSING_GROQ_API_KEY"

DEFAULT_GROQ_MODEL = settings.groq_model
CLASSIFIER_MODEL_NAME = settings.groq_classifier_model
RESEARCH_MODEL_NAME = settings.resolved_research_model
SYNTHESIZER_MODEL_NAME = settings.groq_synthesizer_model

classifier_model = ChatGroq(model=CLASSIFIER_MODEL_NAME, api_key=groq_key, temperature=0.0)
research_model = ChatGroq(model=RESEARCH_MODEL_NAME, api_key=groq_key, temperature=0.2)
groq_model = ChatGroq(model=SYNTHESIZER_MODEL_NAME, api_key=groq_key, temperature=0.1)
