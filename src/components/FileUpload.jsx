import { useState } from 'react';
import supabase from '../supabaseClient';
import { generateGeminiStream } from '../utils/geminiClient';

function FileUpload({ userId, onUploadComplete }) {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState({ text: '', type: '' });
  const [extractedInfo, setExtractedInfo] = useState(null);

  const handleFileChange = (e) => {
    const selectedFile = e.target.files[0];

    if (selectedFile) {
      setFile(selectedFile);
      setMessage({ text: '', type: '' });
      setExtractedInfo(null);
    }
  };

  const extractTextFromFile = async (file) => {
    const fileType = file.type;

    if (fileType.startsWith('image/') || fileType === 'application/pdf') {
      return await convertToBase64(file);
    } else {
      const text = await file.text();

      return {
        type: 'document',
        content: text,
        name: file.name
      };
    }
  };

  const convertToBase64 = async (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onload = (e) => {
        resolve({
          type: file.type.startsWith('image/') ? 'image' : 'pdf',
          base64: e.target.result,
          mimeType: file.type,
          name: file.name
        });
      };

      reader.onerror = () => {
        reject(new Error('Unable to read the selected file.'));
      };

      reader.readAsDataURL(file);
    });
  };

  const analyzeWithLLM = async (fileData) => {
    const parts = [];

    if (fileData.type === 'image' || fileData.type === 'pdf') {
      const promptText = fileData.type === 'image'
        ? 'Analyze this image and extract all relevant information including: objects, text, people, locations, dates, and any other important details. Provide a comprehensive structured summary.'
        : 'Analyze this PDF document thoroughly and extract ALL information including: main topics, key points, important dates, names, locations, data, tables, and any other relevant details. Provide a comprehensive structured summary of the ENTIRE document.';

      parts.push({ text: promptText });

      const base64Data = fileData.base64.split(',')[1];

      parts.push({
        inlineData: {
          mimeType: fileData.mimeType,
          data: base64Data
        }
      });

      const contents = [{
        role: 'user',
        parts: parts
      }];

      // Secure backend request
      const response = generateGeminiStream(contents);

      let fullText = '';

      for await (const chunk of response) {
        fullText += chunk.text;
      }

      return fullText;

    } else {
      const contentPreview = fileData.content.substring(0, 10000);

      const prompt = `Provide a brief summary (2-3 sentences) of this document:\n\n${contentPreview}`;

      parts.push({ text: prompt });

      const contents = [{
        role: 'user',
        parts: parts
      }];

      // Secure backend request
      const response = generateGeminiStream(contents);

      let summary = '';

      for await (const chunk of response) {
        summary += chunk.text;
      }

      return `SUMMARY:\n${summary}\n\n---\n\nFULL CONTENT:\n${fileData.content}`;
    }
  };

  const handleUpload = async () => {
    if (!file) {
      setMessage({
        text: 'Please select a file',
        type: 'error'
      });

      return;
    }

    if (loading) return;

    setLoading(true);

    setMessage({
      text: 'Processing file...',
      type: 'info'
    });

    try {
      const fileData = await extractTextFromFile(file);

      setMessage({
        text: 'Analyzing with AI...',
        type: 'info'
      });

      const analysis = await analyzeWithLLM(fileData);

      setExtractedInfo(analysis);

      const { error } = await supabase
        .from('file_uploads')
        .insert({
          user_id: userId,
          file_name: file.name,
          file_type: file.type,
          file_size: file.size,
          extracted_info: analysis,
          created_at: new Date().toISOString()
        });

      if (error) throw error;

      setMessage({
        text: 'File processed and saved successfully!',
        type: 'success'
      });

      setFile(null);

      // Notify parent component to refresh file list
      if (onUploadComplete) {
        onUploadComplete();
      }

    } catch (error) {
      console.error('Error:', error);

      setMessage({
        text: error.message,
        type: 'error'
      });

    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="file-upload">
      <h2>Upload File</h2>

      <div className="upload-section">
        <input
          type="file"
          onChange={handleFileChange}
          accept="image/*,.pdf,.doc,.docx,.txt"
          className="file-input"
          disabled={loading}
        />

        {file && (
          <div className="file-info">
            <p>
              <strong>Selected:</strong> {file.name}
            </p>

            <p>
              <strong>Size:</strong> {(file.size / 1024).toFixed(2)} KB
            </p>
          </div>
        )}

        <button
          className="button upload-button"
          onClick={handleUpload}
          disabled={!file || loading}
        >
          {loading ? 'Processing...' : 'Upload & Analyze'}
        </button>
      </div>

      {message.text && (
        <p className={message.type}>
          {message.text}
        </p>
      )}

      {extractedInfo && (
        <div className="extracted-info">
          <h3>Extracted Information:</h3>
          <pre>{extractedInfo}</pre>
        </div>
      )}
    </div>
  );
}

export default FileUpload;