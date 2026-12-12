-- Fix verified wrong correct_index on Geometry question:
-- Regular hexagonal prism: V = 350, h = 14 => B = 25 => (3*sqrt(3)/2)*s^2 = 25 => P = 6s = 10*root4(12) (option index 0, not 1).
update public.questions
set correct_index = 0
where question_text ilike '%regular hexagonal prism has a volume of 350 cubic inches%'
  and correct_index = 1;
