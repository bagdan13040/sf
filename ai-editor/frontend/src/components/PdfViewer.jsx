import React, { useState, useCallback } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';
import './PdfViewer.css';

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

const API_BASE = 'http://localhost:5000/api';

export function PdfViewer({ path }) {
  const [numPages, setNumPages]   = useState(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [scale, setScale]         = useState(1.2);
  const [error, setError]         = useState(null);

  const src      = `${API_BASE}/workspaces/file/raw?path=${encodeURIComponent(path)}`;
  const filename = path.split(/[/\\]/).pop();

  const onLoadSuccess = useCallback(({ numPages }) => {
    setNumPages(numPages);
    setPageNumber(1);
    setError(null);
  }, []);

  const onLoadError = useCallback((err) => {
    setError(err.message || 'Ошибка загрузки PDF');
  }, []);

  return (
    <div className="pdf-viewer">
      <div className="pdf-toolbar">
        <span className="pdf-filename">{filename}</span>
        <div className="pdf-controls">
          <button className="pdf-btn" onClick={() => setPageNumber(p => Math.max(1, p - 1))} disabled={pageNumber <= 1}>‹</button>
          <span className="pdf-page-info">{pageNumber} / {numPages ?? '?'}</span>
          <button className="pdf-btn" onClick={() => setPageNumber(p => Math.min(numPages ?? 1, p + 1))} disabled={pageNumber >= (numPages ?? 1)}>›</button>
          <button className="pdf-btn" onClick={() => setScale(s => Math.max(0.5, s - 0.2))}>−</button>
          <span className="pdf-zoom">{Math.round(scale * 100)}%</span>
          <button className="pdf-btn" onClick={() => setScale(s => Math.min(3, s + 0.2))}>+</button>
        </div>
        <a className="pdf-open-btn" href={src} target="_blank" rel="noreferrer">Открыть в системе</a>
      </div>

      <div className="pdf-body">
        {error ? (
          <div className="pdf-error">
            <p>Не удалось загрузить PDF</p>
            <p className="pdf-error-detail">{error}</p>
            <a href={src} target="_blank" rel="noreferrer" className="pdf-open-btn">Открыть в системе</a>
          </div>
        ) : (
          <Document
            file={src}
            onLoadSuccess={onLoadSuccess}
            onLoadError={onLoadError}
            loading={<div className="pdf-loading">Загрузка…</div>}
          >
            <Page
              pageNumber={pageNumber}
              scale={scale}
              renderTextLayer={true}
              renderAnnotationLayer={true}
            />
          </Document>
        )}
      </div>
    </div>
  );
}
