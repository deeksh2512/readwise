
import React, { useState } from 'react';
import axios from 'axios';
import ReactMarkdown from 'react-markdown';
import './App.css';

const API_BASE_URL = 'http://localhost:8000';

const App = () => {
  const [selectedFile, setSelectedFile] = useState(null);
  const [bookContent, setBookContent] = useState(''); // Stores the raw text
  const [apiResponse, setApiResponse] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [currentTab, setCurrentTab] = useState('summary');
  
  const [qnaQuestion, setQnaQuestion] = useState('');
  const [selectedTone, setSelectedTone] = useState("Simple");

  // --- 1. UPDATED FILE HANDLER ---
  const handleFileChange = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    setSelectedFile(file);
    setApiResponse(null);
    setBookContent(''); // Clear old content
    setIsLoading(true);

    // Check file type
    const isPdf = file.name.toLowerCase().endsWith('.pdf');

    if (isPdf) {
      // If PDF: Send to backend to extract text immediately
      const formData = new FormData();
      formData.append('file', file);

      try {
        const response = await axios.post(`${API_BASE_URL}/extract_from_file`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
        setBookContent(response.data.extracted_text);
        console.log("PDF Text Extracted Successfully");
      } catch (error) {
        console.error("Extraction Failed", error);
        alert("Failed to read PDF. Please try a different file.");
      } finally {
        setIsLoading(false);
      }
    } else {
      // If TXT: Read locally
      const reader = new FileReader();
      reader.onload = (e) => {
        setBookContent(e.target.result);
        setIsLoading(false);
      };
      reader.readAsText(file);
    }
  };

  // --- 2. FEATURE REQUEST (Uses stored bookContent) ---
  const handleFeatureRequest = async (promptType, userInput = "") => {
    if (!bookContent) {
      alert("Please wait for the file to finish processing or upload a file first.");
      return;
    }
    
    setIsLoading(true);
    setApiResponse(null);

    try {
      // We send the TEXT string, not the file
      const response = await axios.post(`${API_BASE_URL}/process_text`, {
        text: bookContent,
        prompt_type: promptType,
        user_input: userInput,
      });
      setApiResponse(response.data.result);
    } catch (error) {
      console.error('API Error:', error);
      setApiResponse('Error processing request.');
    } finally {
      setIsLoading(false);
    }
  };

  // --- 3. CHAPTER SUMMARIES (Still sends file for robust splitting) ---
  const handleChapterSummaries = async () => {
    if (!selectedFile) {
      alert("Please select a file.");
      return;
    }
    setIsLoading(true);
    setApiResponse(null);

    const formData = new FormData();
    formData.append('file', selectedFile);

    try {
      const response = await axios.post(`${API_BASE_URL}/summarize_chapters`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setApiResponse(response.data.chapter_summaries);
    } catch (error) {
      console.error('Chapter Error:', error);
      setApiResponse('Error generating chapter summaries.');
    } finally {
      setIsLoading(false);
    }
  };

  // --- 4. RENDER HELPERS ---
  const renderContent = () => {
    if (isLoading) return <div className="loading-spinner">Processing...</div>;

    switch (currentTab) {
      case 'summary':
        return (
          <>
            <h3>1. Chapter-wise Summaries</h3>
            <button onClick={handleChapterSummaries} disabled={!selectedFile}>Generate Chapter Summaries</button>
            
            {Array.isArray(apiResponse) && apiResponse.map(ch => (
              <details key={ch.chapter_number}>
                <summary>Chapter {ch.chapter_number}</summary>
                <p>{ch.summary}</p>
              </details>
            ))}
            
            <hr/>
            
            <h3>4. Full Summary</h3>
            <button onClick={() => handleFeatureRequest('FULL SUMMARY')}>Generate Full Summary</button>
            {typeof apiResponse === 'string' && (
              <div className="result-box">
                <ReactMarkdown>{apiResponse}</ReactMarkdown>
              </div>
            )}
          </>
        );

      case 'theme':
        return (
          <>
            <h3>2. Theme & Concept Extraction</h3>
            <button onClick={() => handleFeatureRequest('THEME MAP')}>Analyze Themes and Relationships</button>
            
            {/* This part was missing before: */}
            {typeof apiResponse === 'string' && (
              <div className="result-box">
                <ReactMarkdown>{apiResponse}</ReactMarkdown>
              </div>
            )}
          </>
        );

      case 'qna':
        return (
          <>
            <h3>5. Q&A Mode (Ask Anything)</h3>
            <textarea 
              rows="3" 
              placeholder="Ask your question about the book..." 
              value={qnaQuestion}
              onChange={(e) => setQnaQuestion(e.target.value)}
            />
            <button onClick={() => handleFeatureRequest('QNA', qnaQuestion)} disabled={!qnaQuestion}>Ask the Book</button>
            
            {/* This part was missing before: */}
            {typeof apiResponse === 'string' && (
              <div className="result-box">
                <ReactMarkdown>{apiResponse}</ReactMarkdown>
              </div>
            )}
          </>
        );

      case 'vocab':
        return (
          <>
            <h3>6. Vocabulary Builder</h3>
            <button onClick={() => handleFeatureRequest('VOCABULARY')}>Generate Vocabulary List</button>
            
            {/* This part was missing before: */}
            {typeof apiResponse === 'string' && (
              <div className="result-box">
                <ReactMarkdown>{apiResponse}</ReactMarkdown>
              </div>
            )}
          </>
        );

      case 'personalize':
        const tones = ["Simple", "Child-friendly", "Professional tone", "Exam-focused", "Interview-focused"];
        return (
          <>
            <h3>7. Personalized Learning Mode</h3>
            <select value={selectedTone} onChange={(e) => setSelectedTone(e.target.value)}>
              {tones.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
            <button onClick={() => handleFeatureRequest('PERSONALIZED', selectedTone)}>Generate Personalized Summary</button>
            
            {/* This part was missing before: */}
            {typeof apiResponse === 'string' && (
              <div className="result-box">
                <ReactMarkdown>{apiResponse}</ReactMarkdown>
              </div>
            )}
          </>
        );

      default:
        return null;
    }
  };

  return (
    <div className="app-container">
      <h1>ReadWise</h1>
      <div className="file-input-section">
        <input type="file" onChange={handleFileChange} accept=".txt, .pdf" />
        {/* Show status of text extraction */}
        {selectedFile && (
             <p style={{marginTop: '10px', fontSize: '0.9em'}}>
                File: <strong>{selectedFile.name}</strong> 
                {bookContent ? <span style={{color:'green'}}> (Ready to analyze)</span> : <span style={{color:'orange'}}> (Extracting text...)</span>}
             </p>
        )}
      </div>

      <div className="tab-bar">
        {['summary', 'theme', 'qna', 'vocab', 'personalize'].map(tab => (
          <button 
            key={tab} 
            className={currentTab === tab ? 'active' : ''}
            onClick={() => { setCurrentTab(tab); setApiResponse(null); }}
          >
            {tab.charAt(0).toUpperCase() + tab.slice(1)}
          </button>
        ))}
      </div>

      <div className="content-area">
        {renderContent()}
      </div>
    </div>
  );
};

export default App;