import React from 'react';

export const BrandLogo: React.FC<{ size?: number }> = ({ size = 34 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="shrink-0"
    aria-hidden="true"
  >
    <rect width="64" height="64" rx="14" fill="#0f5c54" />
    <rect x="12" y="13" width="40" height="38" rx="6" fill="#ffffff" />
    <rect x="17" y="19" width="13" height="8.5" rx="2" fill="#d9f0ec" stroke="#0f5c54" strokeWidth="1.5" />
    <rect x="34" y="19" width="13" height="8.5" rx="2" fill="#fef6e0" stroke="#c98208" strokeWidth="1.5" />
    <rect x="17" y="31" width="13" height="8.5" rx="2" fill="#0f5c54" />
    <path d="M21 35.3l2 2 4-4.2" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="34" y="31" width="13" height="8.5" rx="2" fill="#d9f0ec" stroke="#0f5c54" strokeWidth="1.5" />
    <rect x="17" y="43.5" width="30" height="3" rx="1.5" fill="#dce4e2" />
    <rect x="17" y="43.5" width="20" height="3" rx="1.5" fill="#0f5c54" />
    <rect x="23" y="9" width="18" height="6" rx="2" fill="#0c4d46" />
  </svg>
);
