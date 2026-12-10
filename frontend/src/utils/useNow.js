import { useEffect, useState } from 'react';

// เวลาปัจจุบันที่ขยับเองทุก ms — ใช้กับ "รอมา N นาที" (คิว Set up · modal งานรอทำ)
const useNow = (ms = 30000) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
};

export default useNow;
