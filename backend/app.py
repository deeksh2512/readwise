import os
import re
import logging
import time
import io
import asyncio
from typing import List
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv

# --- IMPORTS & SETUP ---
try:
    import PyPDF2
except ImportError:
    raise ImportError("Please run: pip install PyPDF2")

try:
    import google.generativeai as genai
    from google.api_core import exceptions as google_exceptions
except Exception as e:
    raise ImportError("Install 'google-generativeai'") from e

load_dotenv()

# Configure Logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("uvicorn")

# API Key Setup
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
if not GEMINI_API_KEY:
    logger.warning("GEMINI_API_KEY not found. Check .env")
else:
    genai.configure(api_key=GEMINI_API_KEY)

# --- MODEL SELECTION ---
def get_best_model():
    # (Kept your existing logic mostly the same, simplified for brevity)
    try:
        available = [m.name.replace("models/", "") for m in genai.list_models() if 'generateContent' in m.supported_generation_methods]
        priority = ["gemini-1.5-flash", "gemini-2.0-flash", "gemini-pro"]
        for p in priority:
            if p in available: return p
        return available[0] if available else "gemini-pro"
    except:
        return "gemini-pro"

DEFAULT_MODEL = get_best_model()
logger.info(f"--- SELECTED MODEL: {DEFAULT_MODEL} ---")

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # Allow all for development
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- HELPER FUNCTIONS ---

def extract_text_helper(file_bytes: bytes, filename: str) -> str:
    """Unified helper to extract text from PDF or TXT bytes"""
    try:
        if filename.endswith(".pdf"):
            pdf_reader = PyPDF2.PdfReader(io.BytesIO(file_bytes))
            text = ""
            for page in pdf_reader.pages:
                extracted = page.extract_text()
                if extracted:
                    text += extracted + "\n"
            return text
        else:
            # Assume text file
            return file_bytes.decode("utf-8", errors="replace")
    except Exception as e:
        logger.error(f"Extraction error: {e}")
        return ""

def generate_ai_response(system_prompt: str, content: str, model: str = DEFAULT_MODEL) -> str:
    try:
        model_obj = genai.GenerativeModel(model)
        prompt = f"{system_prompt}\n\nUser content:\n{content}"
        response = model_obj.generate_content(prompt)
        return (response.text or "").strip()
    except google_exceptions.ResourceExhausted:
        time.sleep(5) # Simple retry
        try:
            model_obj = genai.GenerativeModel(model)
            response = model_obj.generate_content(prompt)
            return (response.text or "").strip()
        except:
            raise HTTPException(status_code=429, detail="AI Service is busy. Please try again.")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI Error: {str(e)}")

# --- API ENDPOINTS ---

# 1. NEW ENDPOINT: Extracts text so Frontend can store it
@app.post("/extract_from_file")
async def extract_from_file(file: UploadFile = File(...)):
    content_bytes = await file.read()
    filename = file.filename.lower()
    
    extracted_text = extract_text_helper(content_bytes, filename)
    
    if not extracted_text.strip():
        raise HTTPException(status_code=400, detail="Could not extract text. File might be empty or a scanned image PDF.")
        
    return {"extracted_text": extracted_text}

# 2. Process Text (Full Summary, QnA, etc.) - Uses STRING input
class ProcessRequest(BaseModel):
    text: str
    prompt_type: str
    user_input: str = ""

@app.post("/process_text")
async def process_text(request: ProcessRequest):
    # Validations
    if len(request.text) < 50:
        raise HTTPException(status_code=400, detail="Text is too short to analyze.")

    prompt_map = {
        "FULL SUMMARY": "You are an expert summarizer. Condense the text into a comprehensive summary.",
        "QNA": f"Answer this question based ONLY on the provided text: {request.user_input}",
        "THEME MAP": "Extract the main 5 themes and key lessons.",
        "VOCABULARY": "Extract 10 difficult academic words with definitions.",
        "PERSONALIZED": f"Rewrite the summary based on this tone: {request.user_input}"
    }
    
    system_prompt = prompt_map.get(request.prompt_type, "Analyze this text.")
    
    # Call AI (Directly or via chunking if needed - simplified here for clarity)
    # You can re-add your 'summarize_large_text' logic here if needed
    result = generate_ai_response(system_prompt, request.text)
    
    return {"result": result}

# 3. Chapter Summaries - Handles File directly (Legacy/Specific support)
@app.post("/summarize_chapters")
async def summarize_chapters(file: UploadFile = File(...)):
    content_bytes = await file.read()
    filename = file.filename.lower()
    
    full_text = extract_text_helper(content_bytes, filename)
    
    if not full_text.strip():
        raise HTTPException(status_code=400, detail="Empty text.")

    # Split Chapters Regex
    chapters = re.split(r'(?i)\n\s*(?:chapter|part)\s+\d+[\.:]?.*?\n|\n\s*[ivx]+\s*[\.:]?.*?\n', full_text)
    chapters = [c.strip() for c in chapters if c.strip()]
    
    if not chapters:
        chapters = [full_text] # Fallback

    chapter_summaries = []
    
    for i, chapter_text in enumerate(chapters, start=1):
        if len(chapter_text) < 50: continue
        
        if i > 1: await asyncio.sleep(2) # Non-blocking sleep
        
        summary = generate_ai_response("Summarize this chapter concisely.", chapter_text)
        chapter_summaries.append({"chapter_number": i, "summary": summary})
        
    return {"chapter_summaries": chapter_summaries}