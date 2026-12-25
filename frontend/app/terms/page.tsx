'use client';

import { LegalPage, type LegalContent } from '@/components/legal-page';

const content: LegalContent = {
  ar: {
    title: 'شروط الاشتراك والاستخدام',
    updated: 'آخر تحديث: ديسمبر 2026',
    intro: 'الشروط دي بتنظّم اشتراكك واستخدامك لمرافق وخدمات IRON HOUSE، من أول العضوية والكلاسات لحد باقات التدريب الخاص. اشتراكك أو استخدامك لحسابك معناه موافقتك عليها.',
    sections: [
      {
        heading: 'العضوية والاشتراك',
        body: [
          'الاشتراك شخصي لصاحبه بس، ومش بيتنقل لشخص تاني ولا بيستخدمه أكتر من فرد إلا في الباقة العائلية وبعدد الأفراد المسجّلين فيها. الدخول بيتم بكود الدخول الخاص بحسابك، وانت مسؤول عن الحفاظ عليه وعدم مشاركته.',
          'مدة الاشتراك بتبدأ من تاريخ التفعيل وبتخلص في تاريخ الانتهاء الموضّح في حسابك. الأسعار المعلنة بالجنيه المصري، وبتتغيّر من وقت للتاني، لكن أي تغيير مش بيأثر على اشتراك شغّال بالفعل.',
        ],
      },
      {
        heading: 'تجميد الاشتراك',
        body: [
          'تقدر تجمّد اشتراكك لفترة مؤقتة في حالات زي السفر أو الامتحانات أو الإصابة، ومدة التجميد بتتضاف لنهاية اشتراكك. التجميد بيتم من حسابك أو عن طريق الاستقبال، ومش بيتلغي بأثر رجعي بعد ما يبدأ.',
        ],
      },
      {
        heading: 'الكلاسات الجماعية والحجز',
        body: [
          'كل كلاس ليه سعة محددة، والحجز بيتم من حسابك قبل الكلاس. لو الكلاس اكتمل تقدر تدخل قائمة الانتظار، ولو فضي مكان هيوصلك تنبيه وبيتحوّل حجزك تلقائيًا حسب ترتيبك في القائمة.',
          'لو مش هتقدر تيجي، الغي حجزك قبل الكلاس بوقت كافٍ عشان المكان يروح لغيرك. تكرار الحجز وعدم الحضور من غير إلغاء ممكن يقيّد أولوية حجزك مؤقتًا.',
        ],
      },
      {
        heading: 'التدريب الخاص',
        body: [
          'باقات التدريب الخاص إضافة على اشتراك الجيم، وسعرها بيختلف حسب المدرب وعدد الحصص، وكل باقة ليها مدة صلاحية موضّحة وقت الشراء. الحصص اللي بتخلص صلاحيتها من غير استخدام مش بتترحّل لباقة جديدة.',
          'إلغاء أو تأجيل حصة التدريب الخاص لازم يتم قبل ميعادها بالمهلة الموضّحة في حسابك؛ الإلغاء في المهلة بيرجّع الحصة لرصيدك، والإلغاء المتأخر أو عدم الحضور بيتحسب حصة مستخدمة.',
        ],
      },
      {
        heading: 'الدفع والاسترداد',
        body: [
          'الدفع بيتم أونلاين أو عند الاستقبال، والاشتراك أو الباقة بيتفعّلوا بعد تأكيد الدفع. لو حصل خطأ في عملية دفع أو اتخصم مبلغ مرتين، كلّمنا وهنراجع العملية ونردّ الفرق لوسيلة الدفع الأصلية.',
          'بعد تفعيل الاشتراك واستخدامه مش بيتم استرداد قيمته نقدًا، لكن تقدر تستخدم التجميد بدل الإلغاء. الحالات الاستثنائية زي الإصابات الموثّقة بتتراجع حالة بحالة مع الإدارة.',
        ],
      },
      {
        heading: 'قواعد الصالة والسلامة',
        body: [
          'اتمرّن بملابس وحذاء رياضي مناسبين، ورجّع الأوزان والمعدات مكانها بعد الاستخدام، وامسح الأجهزة بعد ما تخلّص. ممنوع التدخين داخل الجيم، وممنوع تصوير الأعضاء التانيين من غير إذنهم.',
          'انت مسؤول عن تقييم حالتك الصحية قبل التمرين واستشارة طبيبك لو عندك أي حالة طبية. التزم بتعليمات المدربين في استخدام الأجهزة، والجيم مش مسؤول عن إصابات ناتجة عن استخدام خاطئ للمعدات أو تجاهل التعليمات، ولا عن فقدان متعلقات شخصية بره الخزائن.',
        ],
      },
      {
        heading: 'إيقاف أو إنهاء الاشتراك',
        body: [
          'يحق للإدارة إيقاف أو إنهاء اشتراك أي عضو بيخالف الشروط دي أو بيسيء استخدام المرافق أو بيعرّض غيره للخطر، بعد إنذاره كلما أمكن. وفي المقابل تقدر تنهي حسابك في أي وقت من غير ما يترتب عليك التزامات مستقبلية، مع تسوية أي مبالغ مستحقة.',
        ],
      },
      {
        heading: 'تعديلات على الشروط',
        body: [
          'ممكن نعدّل الشروط دي من وقت للتاني، وهننشر النسخة المحدّثة في الصفحة دي بتاريخها. استمرارك في استخدام اشتراكك بعد التعديل معناه موافقتك على الشروط الجديدة.',
        ],
      },
    ],
    contact: 'عندك سؤال عن الاشتراك أو أي شرط من دول؟ كلّمنا على',
  },
  en: {
    title: 'Membership Terms',
    updated: 'Last updated: December 2026',
    intro: 'These terms govern your membership and use of IRON HOUSE facilities and services, from memberships and classes to personal-training packages. Joining or using your account means you accept them.',
    sections: [
      {
        heading: 'Membership',
        body: [
          'Membership is personal to its holder and cannot be transferred or shared, except under the family plan for its registered members. Entry uses the personal code in your account, which you are responsible for keeping private.',
          'Your membership runs from its activation date to the end date shown in your account. Prices are in Egyptian pounds and may change over time, but changes never affect a membership already running.',
        ],
      },
      {
        heading: 'Freezing your membership',
        body: [
          'You can freeze your membership temporarily for travel, exams or injury, and the frozen period is added to your end date. Freezing is done from your account or at the front desk and cannot be backdated once started.',
        ],
      },
      {
        heading: 'Group classes and booking',
        body: [
          'Every class has a fixed capacity and is booked from your account in advance. If a class is full you can join the waitlist; when a spot opens you are notified and promoted automatically in waitlist order.',
          'If you cannot make it, cancel in good time so someone else can take the spot. Repeated no-shows without cancelling may temporarily limit your booking priority.',
        ],
      },
      {
        heading: 'Personal training',
        body: [
          'Personal-training packages are an add-on to gym membership, priced by coach and session count, each with a validity period shown at purchase. Sessions that expire unused do not carry over to a new package.',
          'Cancelling or rescheduling a session must happen within the window shown in your account; cancelling in time returns the session to your balance, while late cancellation or no-show counts as a used session.',
        ],
      },
      {
        heading: 'Payment and refunds',
        body: [
          'Payment is made online or at the front desk, and memberships or packages activate once payment is confirmed. If a payment errors or is charged twice, contact us and we will review it and refund the difference to the original payment method.',
          'Once a membership is activated and used it is not refundable in cash; freezing is available instead of cancelling. Exceptional cases such as documented injuries are reviewed individually with management.',
        ],
      },
      {
        heading: 'Gym floor rules and safety',
        body: [
          'Train in suitable sportswear and shoes, return weights and equipment after use, and wipe down machines when you finish. Smoking is not allowed inside the gym, and filming other members without their permission is prohibited.',
          'You are responsible for assessing your health before training and consulting your doctor about any medical condition. Follow coach instructions when using equipment; the gym is not liable for injuries from misuse of equipment or ignoring instructions, or for personal belongings left outside lockers.',
        ],
      },
      {
        heading: 'Suspension or termination',
        body: [
          'Management may suspend or end the membership of anyone who breaks these terms, misuses the facilities, or endangers others, with a warning where possible. You may close your account at any time with no future obligations, once any outstanding amounts are settled.',
        ],
      },
      {
        heading: 'Changes to these terms',
        body: [
          'We may update these terms from time to time and will publish the revised version on this page with its date. Continuing to use your membership after a change means you accept the new terms.',
        ],
      },
    ],
    contact: 'Questions about membership or any of these terms? Message us on',
  },
};

export default function Page() {
  return <LegalPage content={content} />;
}
