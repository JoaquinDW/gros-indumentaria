-- The Mercado Pago webhook used to store approved payments with status 'paid',
-- a value the admin panel does not know (it showed those orders as "Pendiente").
-- The admin panel uses 'approved' for a paid order.

UPDATE orders
SET status = 'approved', updated_at = NOW()
WHERE status = 'paid';
