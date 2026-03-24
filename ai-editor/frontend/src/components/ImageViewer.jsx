import React, { useState } from 'react';
import './ImageViewer.css';

const API_BASE = 'http://localhost:5000/api';

export function ImageViewer({ path }) {
  const src = `${API_BASE}/workspaces/file/raw?path=${encodeURIComponent(path)}`;
  const filename = path.split(/[/\\]/).pop();
  const [imgError, setImgError] = useState(false);

  return (
    <div className="img-viewer">
      <div className="img-toolbar">
        <span className="img-filename">{filename}</span>
        <a className="img-open-btn" href={src} target="_blank" rel="noreferrer">
          Открыть в системе
        </a>
      </div>
      <div className="img-body">
        {imgError
          ? <div className="img-load-error">Не удалось загрузить изображение</div>
          : <img className="img-content" src={src} alt={filename} onError={() => setImgError(true)} />
        }
      </div>
    </div>
  );
}
