package cms

import "strings"

// letter is a letter to an editor in three languages, one after another:
// an account has no language of its own. {portal}, {site} and {link} are
// filled in.
type letter struct {
	name, subject string
	az, en, ru    string
}

func (l letter) render(site, link string) (subject, text string) {
	fill := strings.NewReplacer("{portal}", exportWords()["brand"], "{site}", site, "{link}", link)
	return fill.Replace(l.subject), fill.Replace(strings.Join([]string{l.az, l.en, l.ru}, "\n\n— — —\n\n") + "\n\n{portal}\n{site}\n")
}

var letterReset = letter{
	name:    "reset",
	subject: "{portal}: yeni parol",
	az: `Salam!

Redaktor paneli üçün yeni parol istənilib. Keçidi açın və yeni parol qoyun:

{link}

Keçid 30 dəqiqə və yalnız bir dəfə işləyir. Telefonunuzdakı tətbiqin kodu da lazım olacaq.

Bunu siz istəməmisinizsə, heç nə etməyin: parolunuz dəyişməyib.`,
	en: `Hello,

A new password was requested for the editors' panel. Open the link and set it:

{link}

The link works once, for 30 minutes. You will also need the code from the app on your phone.

If it was not you, do nothing: your password has not changed.`,
	ru: `Здравствуйте!

Для панели редакторов запрошен новый пароль. Откройте ссылку и задайте его:

{link}

Ссылка работает один раз и 30 минут. Понадобится и код из приложения на телефоне.

Если это были не вы, ничего не делайте: пароль не изменился.`,
}

var letterPassword = letter{
	name:    "password",
	subject: "{portal}: şifrəniz dəyişdirildi",
	az: `Salam!

Redaktor panelində şifrəniz dəyişdirildi, digər cihazlardan çıxış edildi.

Bunu siz etməmisinizsə, dərhal baş administratora xəbər verin.`,
	en: `Hello,

Your password for the editors' panel was changed, and the other devices were signed out.

If it was not you, tell the head administrator at once.`,
	ru: `Здравствуйте!

Ваш пароль от панели редакторов изменён, на других устройствах выполнен выход.

Если это были не вы, сразу сообщите главному администратору.`,
}

var letterTOTP = letter{
	name:    "totp",
	subject: "{portal}: iki mərhələli giriş sıfırlandı",
	az: `Salam!

Baş administrator iki mərhələli girişinizi sıfırladı. Köhnə tətbiq kodu və ehtiyat kodları daha işləmir.

{site}/cms/login səhifəsində e-poçt və parolla daxil olun: tətbiqi yenidən qoşacaqsınız.

Bunu siz istəməmisinizsə, baş administratora xəbər verin.`,
	en: `Hello,

The head administrator has reset your two-factor sign-in. The old app code and recovery codes do not work any more.

Sign in with your e-mail and password at {site}/cms/login: you will set up the app again.

If you did not ask for this, tell the head administrator.`,
	ru: `Здравствуйте!

Главный администратор сбросил ваш двухфакторный вход. Старый код из приложения и резервные коды больше не работают.

Войдите по e-mail и паролю на {site}/cms/login: приложение подключится заново.

Если вы об этом не просили, сообщите главному администратору.`,
}
