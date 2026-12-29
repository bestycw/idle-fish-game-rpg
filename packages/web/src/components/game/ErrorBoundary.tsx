import { Component, type ErrorInfo, type ReactNode } from 'react';
import { exportRawSaveText, restoreBackupSaveToLocal } from '@/adapters/localSave';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
  copied: boolean;
  restored: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, copied: false, restored: false };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[moyu] 界面渲染异常:', error, info.componentStack);
  }

  private handleCopySave = async () => {
    const raw = exportRawSaveText();
    if (!raw) return;
    try {
      await navigator.clipboard.writeText(raw);
      this.setState({ copied: true });
    } catch {
      window.prompt('复制以下存档文本用于备份：', raw);
    }
  };

  private handleRestoreBackup = async () => {
    const ok = await restoreBackupSaveToLocal();
    if (ok) {
      this.setState({ restored: true });
      window.location.reload();
    }
  };

  render() {
    if (!this.state.error) return this.props.children;
    const raw = exportRawSaveText();
    return (
      <div
        role="alert"
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          background: '#0b0e13',
          color: '#e8e4dc',
        }}
      >
        <section
          style={{
            maxWidth: '520px',
            width: '100%',
            border: '1px solid #2a3444',
            borderRadius: '8px',
            background: '#141a22',
            padding: '20px',
            display: 'grid',
            gap: '12px',
          }}
        >
          <h1 style={{ margin: 0, fontSize: '18px', color: '#e2a04a' }}>界面遇到意外异常</h1>
          <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.6, color: '#9a948a' }}>
            你的本地存档未被清空。建议先刷新重试；若反复出现，请先复制备份存档，再尝试从镜像恢复。
          </p>
          <pre
            style={{
              margin: 0,
              padding: '10px',
              borderRadius: '4px',
              background: '#0b0e13',
              border: '1px solid #2a3444',
              fontSize: '12px',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              maxHeight: '140px',
              overflow: 'auto',
            }}
          >
            {this.state.error.message || String(this.state.error)}
          </pre>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                padding: '8px 14px',
                borderRadius: '6px',
                border: 'none',
                background: '#e2a04a',
                color: '#1a1208',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              重新加载
            </button>
            {raw ? (
              <button
                type="button"
                onClick={this.handleCopySave}
                style={{
                  padding: '8px 14px',
                  borderRadius: '6px',
                  border: '1px solid #2a3444',
                  background: '#1e2733',
                  color: '#e8e4dc',
                  cursor: 'pointer',
                }}
              >
                {this.state.copied ? '已复制存档备份' : '复制存档备份'}
              </button>
            ) : null}
            <button
              type="button"
              onClick={this.handleRestoreBackup}
              style={{
                padding: '8px 14px',
                borderRadius: '6px',
                border: '1px solid #2a3444',
                background: '#1e2733',
                color: '#e8e4dc',
                cursor: 'pointer',
              }}
            >
              {this.state.restored ? '恢复中…' : '尝试从镜像恢复'}
            </button>
          </div>
        </section>
      </div>
    );
  }
}
