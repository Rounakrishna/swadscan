# Meta WhatsApp Cloud API Setup Guide

DinePulse uses a **Transactional Outbox + Celery Worker** to dispatch real-time order alerts via the official Meta WhatsApp Cloud API (`v21.0`).

## 1. Prerequisites
1. A Meta Business Portfolio & Meta Developer App with the **WhatsApp** product enabled.
2. A registered WhatsApp Business Phone Number ID (`WHATSAPP_PHONE_NUMBER_ID`).
3. A permanent System User Access Token (`WHATSAPP_ACCESS_TOKEN`) with `whatsapp_business_messaging` permission.
4. An approved WhatsApp message template (default template name: `new_order_alert`, language `en_US`) containing 3 body parameters:
   - `{{1}}`: Order number (e.g., `ORD-1001`)
   - `{{2}}`: Table number (e.g., `T-04`)
   - `{{3}}`: Order total with currency symbol (e.g., `$42.50`)

## 2. Environment Configuration
Set these variables in `.env`:
```env
WHATSAPP_ENABLED=true
WHATSAPP_API_VERSION=v21.0
WHATSAPP_API_BASE_URL=https://graph.facebook.com
WHATSAPP_PHONE_NUMBER_ID=your_phone_number_id
WHATSAPP_ACCESS_TOKEN=your_system_user_token
WHATSAPP_DEFAULT_TEMPLATE_NAME=new_order_alert
WHATSAPP_DEFAULT_LANGUAGE_CODE=en_US
```

## 3. Restaurant Configuration
In the Restaurant Owner/Manager Dashboard under **Settings**:
1. Enable **WhatsApp Order Alerts**.
2. Set **WhatsApp Alert Phone (E.164)** (e.g., `+15551234567`).

## 4. Behavior When Credentials Are Missing
If `WHATSAPP_ENABLED=false` or credentials are unset, DinePulse safely marks outbound notifications as `SKIPPED` with an actionable error message in **Notifications**, without failing order placement. Once credentials are configured, failed or skipped alerts can be retried individually from the **Notifications** tab.
