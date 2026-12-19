import React from 'react';
import { DashboardSummaryMetrics } from './DashboardSummaryMetrics';

interface DashboardLayoutProps {
  children: React.ReactNode;
  onSelectAuthorization?: (id: string) => void;
}

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({ 
  children, 
  onSelectAuthorization 
}) => {
  return (
    <div className="space-y-6">
      {/* Top Summary Metrics Card Row */}
      <section aria-label="Operational Summary Metrics">
        <DashboardSummaryMetrics onSelectAuthorization={onSelectAuthorization} />
      </section>

      {/* Role-Specific Dashboard Content */}
      <div className="space-y-6">
        {children}
      </div>
    </div>
  );
};
