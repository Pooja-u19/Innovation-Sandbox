interface BudgetBarProps {
  current: number;
  limit: number;
}

export function BudgetBar({ current, limit }: BudgetBarProps) {
  const percentage = Math.min((current / limit) * 100, 100);
  const color = percentage >= 100 ? 'bg-red-500' : percentage >= 80 ? 'bg-yellow-500' : 'bg-green-500';

  return (
    <div className="w-full">
      <div className="flex justify-between text-sm mb-1">
        <span>${current.toFixed(2)}</span>
        <span>${limit}</span>
      </div>
      <div className="w-full bg-gray-200 rounded-full h-2">
        <div className={`h-2 rounded-full ${color}`} style={{ width: `${percentage}%` }} />
      </div>
      <div className="text-xs text-gray-500 mt-1">{percentage.toFixed(0)}% used</div>
    </div>
  );
}
