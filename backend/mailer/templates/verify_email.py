import html
from datetime import datetime

from mailer.brand import LOGO_CID, EmailBrand


def verifyEmailTemplateView(name: str, new_email: str, otp: str, brand: EmailBrand) -> str:
    current_year = datetime.now().year
    colors = brand.colors
    app_name = html.escape(brand.app_name)
    # Format OTP with spaces between digits for readability
    otp_spaced = " ".join(list(otp))
    # Escape user-controlled values to prevent HTML injection in the email
    name = html.escape(name)
    new_email = html.escape(new_email)

    return f"""\
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Verify Email Address</title>
</head>
<body style="margin:0;padding:0;background-color:{colors["app_bg"]};font-family:Arial,'Helvetica Neue',Helvetica,sans-serif;">
  <table width="100%" border="0" cellpadding="0" cellspacing="0" style="background-color:{colors["app_bg"]};padding:32px 0;">
    <tr>
      <td align="center">
        <!-- Card -->
        <table width="540" border="0" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,0.08);">

          <!-- Header -->
          <tr>
            <td style="padding:28px 36px 0 36px;">
              <table width="100%" border="0" cellpadding="0" cellspacing="0">
                <tr>
                  <td>
                    <img src="cid:{LOGO_CID}" alt="{app_name}" width="{brand.logo_width}" height="{brand.logo_height}"
                         style="display:block;border:0;" />
                  </td>
                </tr>
                <tr>
                  <td style="padding-top:6px;">
                    <span style="font-size:12px;color:#888888;">Verify Email Address</span>
                  </td>
                </tr>
                <tr>
                  <td style="padding-top:16px;">
                    <hr style="border:none;border-top:3px solid {colors["primary"]};margin:0;" />
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:28px 36px 8px 36px;">
              <h2 style="margin:0 0 12px 0;font-size:20px;font-weight:700;color:{colors["fg"]};">Verify Your Email Address</h2>
              <p style="margin:0 0 20px 0;font-size:14px;color:#444444;line-height:1.6;">
                Hi <strong>{name}</strong>, you requested to change your email address to
                <strong style="color:{colors["fg"]};">{new_email}</strong>.
              </p>

              <!-- Security notice -->
              <table width="100%" border="0" cellpadding="0" cellspacing="0" style="margin-bottom:20px;">
                <tr>
                  <td style="background:#fff0f0;border-left:4px solid #e74c3c;border-radius:4px;padding:12px 16px;">
                    <span style="font-size:13px;color:#c0392b;">
                      <strong>Security:</strong> If you didn&rsquo;t request this, ignore this email and change your password.
                    </span>
                  </td>
                </tr>
              </table>

              <!-- OTP box -->
              <table width="100%" border="0" cellpadding="0" cellspacing="0" style="margin-bottom:20px;">
                <tr>
                  <td align="center" style="background:{colors["primary_50"]};border-radius:8px;padding:28px 16px;">
                    <p style="margin:0 0 12px 0;font-size:11px;font-weight:700;letter-spacing:2px;color:{colors["primary"]};text-transform:uppercase;">
                      Verification Code
                    </p>
                    <p style="margin:0 0 12px 0;font-size:42px;font-weight:700;letter-spacing:14px;color:{colors["primary_900"]};font-family:'Courier New',monospace;">
                      {otp_spaced}
                    </p>
                    <p style="margin:0;font-size:12px;color:{colors["primary"]};">Valid for 10 minutes</p>
                  </td>
                </tr>
              </table>

              <!-- How to verify -->
              <table width="100%" border="0" cellpadding="0" cellspacing="0" style="margin-bottom:20px;">
                <tr>
                  <td style="background:{colors["primary_50"]};border:1px solid {colors["primary_100"]};border-radius:8px;padding:16px 20px;">
                    <p style="margin:0 0 8px 0;font-size:13px;font-weight:600;color:{colors["primary_700"]};">How to verify:</p>
                    <ul style="margin:0;padding-left:18px;font-size:13px;color:{colors["primary_700"]};line-height:2;">
                      <li>Copy the 6-digit code above</li>
                      <li>Return to your account settings</li>
                      <li>Enter the code in the verification field</li>
                    </ul>
                  </td>
                </tr>
              </table>

              <!-- Time-sensitive warning -->
              <table width="100%" border="0" cellpadding="0" cellspacing="0" style="margin-bottom:16px;">
                <tr>
                  <td style="background:#fef9e7;border-left:4px solid #f39c12;border-radius:4px;padding:12px 16px;">
                    <span style="font-size:13px;color:#b7770d;">
                      <strong>Time-sensitive:</strong> Code expires in 10 minutes. Request a new one if needed.
                    </span>
                  </td>
                </tr>
              </table>

              <!-- Never share -->
              <table width="100%" border="0" cellpadding="0" cellspacing="0" style="margin-bottom:28px;">
                <tr>
                  <td style="background:#f4f4f4;border-radius:4px;padding:10px 16px;">
                    <span style="font-size:12px;color:#555555;">
                      <strong>Never share this code</strong> with anyone.
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background:#f8f8f8;border-top:1px solid #eeeeee;padding:20px 36px;text-align:center;">
              <p style="margin:0 0 4px 0;font-size:12px;color:#999999;">&copy; {current_year} {app_name}. All rights reserved.</p>
              <p style="margin:0;font-size:11px;color:#bbbbbb;">Automated security verification</p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
"""
