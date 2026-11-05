import type { ReactNode } from 'react';
import { SimulatedBadge } from './SimulatedBadge';

export function PageHeader({
  title, subtitle, actions, breadcrumb,
}: { title: string; subtitle?: ReactNode; actions?: ReactNode; breadcrumb?: ReactNode }) {
  return (
    <>
      {breadcrumb && <div className="app-breadcrumb">{breadcrumb}</div>}
      <div className="page-header-block">
        <div>
          <h1 className="page-title">{title} <SimulatedBadge /></h1>
          {subtitle && <div className="page-subtitle">{subtitle}</div>}
        </div>
        {actions && <div className="page-actions">{actions}</div>}
      </div>
    </>
  );
}
