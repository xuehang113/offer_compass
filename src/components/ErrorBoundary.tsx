import React from 'react';

interface State {
  error: Error | null;
}

/** Keeps one corrupt record from blanking the whole app. */
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px' }}>
        <div
          style={{
            maxWidth: '440px',
            background: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-xl)',
            boxShadow: 'var(--shadow-md)',
            padding: '28px 30px'
          }}
        >
          <p style={{ fontSize: '11px', fontWeight: 600, letterSpacing: '0.07em', textTransform: 'uppercase', color: '#e8476b', margin: 0 }}>
            出错了
          </p>
          <h2 style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)', margin: '8px 0 10px' }}>
            这个页面没能渲染出来
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.7, margin: '0 0 18px' }}>
            你的投递数据仍保存在本机浏览器里，没有丢失。可以先返回列表，或刷新页面重试。
          </p>
          <pre
            style={{
              fontSize: '11px',
              color: 'var(--text-muted)',
              background: 'var(--bg-sunken)',
              borderRadius: 'var(--radius-sm)',
              padding: '10px 12px',
              margin: '0 0 18px',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word'
            }}
          >
            {error.message}
          </pre>
          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              onClick={() => {
                window.location.hash = '#/';
                this.setState({ error: null });
              }}
              style={{
                padding: '9px 16px',
                borderRadius: 'var(--radius-sm)',
                border: 'none',
                background: 'var(--accent)',
                color: '#fff',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
                boxShadow: 'var(--shadow-glow)'
              }}
            >
              返回投递列表
            </button>
            <button
              onClick={() => window.location.reload()}
              style={{
                padding: '9px 16px',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--border-subtle)',
                background: 'var(--bg-primary)',
                color: 'var(--text-secondary)',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              刷新页面
            </button>
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
