import React from 'react';

interface LogoProps {
  className?: string;
  showWordmark?: boolean;
  theme?: 'light' | 'dark' | 'auto';
  size?: 'sm' | 'md' | 'lg' | 'xl';
  tagline?: string;
}

export const AuthFlowLogo: React.FC<LogoProps> = ({
  className = '',
  showWordmark = true,
  theme = 'light',
  size = 'md',
  tagline
}) => {
  const sizeMap = {
    sm: { icon: 34, text: 'text-lg', tag: 'text-[9px]' },
    md: { icon: 44, text: 'text-2xl', tag: 'text-[11px]' },
    lg: { icon: 56, text: 'text-3xl', tag: 'text-xs' },
    xl: { icon: 72, text: 'text-4xl', tag: 'text-sm' }
  };

  const currentSize = sizeMap[size];
  const isDark = theme === 'dark';

  return (
    <div className={`flex items-center gap-2.5 select-none ${className}`}>
      <img
        src="/assets/aistudio/Healthcare_Workflow_A_Logo_a97da7a7.png"
        alt="AuthFlow AI Logo"
        width={currentSize.icon}
        height={currentSize.icon}
        className={`shrink-0 object-contain transition-transform duration-200 hover:scale-105 ${
          isDark ? 'rounded-xl bg-white p-0.5' : 'mix-blend-multiply'
        }`}
      />

      {showWordmark && (
        <div className="flex flex-col">
          <div className="flex items-center tracking-tight leading-none">
            <span className={`font-bold font-sans ${currentSize.text} ${isDark ? 'text-white' : 'text-slate-900'}`}>
              AuthFlow
            </span>
            <span className={`font-bold font-sans ${currentSize.text} ml-1.5 text-teal-600`}>
              AI
            </span>
          </div>
          {tagline && (
            <span className={`${currentSize.tag} font-medium tracking-wide text-teal-600 dark:text-teal-400 mt-0.5`}>
              {tagline}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
