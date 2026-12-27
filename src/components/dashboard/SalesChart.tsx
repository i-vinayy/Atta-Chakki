"use client";

import React from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";

interface ChartPoint {
  day: string;
  sales: number;
  expenses: number;
}

export function SalesChart({ data }: { data: ChartPoint[] }) {
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E8E1D3" vertical={false} />
          <XAxis
            dataKey="day"
            tick={{ fontSize: 11, fill: "#5C5950" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 11, fill: "#8C887C" }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => (v >= 1000 ? `₹${Math.round(v / 1000)}k` : `₹${v}`)}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#FBF8F1",
              borderColor: "#DCD4C5",
              borderRadius: "14px",
              fontSize: "12px",
            }}
            formatter={(value: any) => [`₹${Number(value).toLocaleString("en-IN")}`, undefined]}
          />
          <Bar
            dataKey="sales"
            name="Sales"
            fill="#1D4ED8"
            radius={[6, 6, 0, 0]}
            maxBarSize={24}
          />
          <Bar
            dataKey="expenses"
            name="Purchases & Spend"
            fill="#BA482C"
            radius={[6, 6, 0, 0]}
            maxBarSize={24}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

