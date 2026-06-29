interface LeaseCountdownProps {
  expirationDate: string;
}

export function LeaseCountdown({ expirationDate }: LeaseCountdownProps) {
  const expiration = new Date(expirationDate);
  const now = new Date();
  const diffMs = expiration.getTime() - now.getTime();
  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    return <span className="text-red-600 font-medium">Expired</span>;
  }

  const color = diffDays <= 3 ? 'text-red-600' : diffDays <= 7 ? 'text-yellow-600' : 'text-gray-700';

  return (
    <div className={color}>
      <span className="font-medium">{diffDays} days</span>
      <div className="text-xs text-gray-500">{expiration.toLocaleDateString()}</div>
    </div>
  );
}
