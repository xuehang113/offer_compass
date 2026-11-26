import React from 'react';
import Icon, { IconName } from './Icon';

interface PageHeaderProps {
  icon: IconName;
  title: string;
  /** Short factual summary, e.g. "10 个岗位 · 8 家公司". */
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  /** Filter chips or secondary controls shown on their own row. */
  toolbar?: React.ReactNode;
}

const PageHeader: React.FC<PageHeaderProps> = ({ icon, title, subtitle, actions, toolbar }) => (
  <header style={{
    padding: '20px 30px 16px',
    flexShrink: 0,
    background: 'var(--bg-secondary)',
    borderBottom: '1px solid var(--border-subtle)'
  }}>
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
        <span style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
          width: '38px', height: '38px', borderRadius: '11px',
          background: 'var(--accent-light)', color: 'var(--accent)'
        }}>
          <Icon name={icon} size={19} strokeWidth={2} />
        </span>
        <div style={{ minWidth: 0 }}>
          <h1 style={{ fontSize: '20px', fontWeight: '700', color: 'var(--text-primary)', letterSpacing: '-0.03em', lineHeight: 1.25 }}>
            {title}
          </h1>
          {subtitle && (
            <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', marginTop: '2px' }}>{subtitle}</p>
          )}
        </div>
      </div>
      {actions && <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>{actions}</div>}
    </div>
    {toolbar && <div style={{ marginTop: '14px' }}>{toolbar}</div>}
  </header>
);

export default PageHeader;
