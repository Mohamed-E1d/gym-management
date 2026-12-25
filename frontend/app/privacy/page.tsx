'use client';

import { LegalPage, type LegalContent } from '@/components/legal-page';

const content: LegalContent = {
  ar: {
    title: 'سياسة الخصوصية',
    updated: 'آخر تحديث: ديسمبر 2026',
    intro: 'خصوصيتك جزء من اشتراكك عندنا. الصفحة دي بتوضّح البيانات اللي بنجمعها لما تعمل حساب أو تشترك في IRON HOUSE، وليه بنحتاجها، وازاي بنحافظ عليها، وحقوقك فيها.',
    sections: [
      {
        heading: 'البيانات اللي بنجمعها',
        body: [
          'لما تعمل حساب بناخد اسمك وبريدك الإلكتروني ورقم موبايلك، عشان نعرفك ونبعتلك تأكيدات الحجز والاشتراك. ولما تشترك أو تشتري باقة تدريب خاص بنسجّل نوع الاشتراك وتاريخ بدايته ونهايته وحالة الدفع.',
          'أثناء استخدامك للجيم بنسجّل حضورك بكود الدخول الخاص بيك، وحجوزات الكلاسات وحصص التدريب الخاص، عشان السعة والحجوزات تفضل مظبوطة وما يحصلش تكدّس.',
          'مش بنجمع أي بيانات صحية أو طبية، ومش بنطلب صور أو مستندات إلا لو احتجناها للتحقق من هوية صاحب الاشتراك عند الاستقبال.',
        ],
      },
      {
        heading: 'بنستخدم بياناتك في إيه',
        body: [
          'بنستخدم بياناتك لتشغيل اشتراكك بس: تفعيل العضوية وتجميدها وتجديدها، حجز الكلاسات والحصص، إرسال تنبيهات قرب انتهاء الاشتراك أو تأكيد الحجز والإلغاء، وإصدار إيصالات الدفع.',
          'مش بنبيع بياناتك ولا بنشاركها مع أي طرف تسويقي، ومش بنبعتلك عروض من شركات تانية. أي رسالة توصلك مننا بتكون عن اشتراكك أو حجزك.',
        ],
      },
      {
        heading: 'الدفع والسجلات المالية',
        body: [
          'عمليات الدفع بتتسجّل عندنا برقم العملية والمبلغ والتاريخ عشان المحاسبة والمراجعة، لكن بيانات كارتك البنكي مش بتتخزّن عندنا أصلًا؛ الدفع بيتم عن طريق بوابة دفع خارجية آمنة.',
          'السجلات المالية بتفضل محفوظة للمدة اللي بيطلبها القانون والمحاسبة، حتى بعد انتهاء اشتراكك، وبعدها بتتمسح أو تتأرشف بشكل مجهول.',
        ],
      },
      {
        heading: 'مين يقدر يشوف بياناتك',
        body: [
          'فريق الاستقبال والإدارة يقدر يشوف بيانات العضوية والحضور لتشغيل الجيم، والمدرب بتاعك يقدر يشوف اسمك وحجوزات حصصك معاه بس. كل حساب ليه صلاحيات على قد دوره، وكلمة سرك متشفّرة ومحدش من الفريق يقدر يشوفها.',
        ],
      },
      {
        heading: 'حقوقك',
        body: [
          'تقدر في أي وقت تطلب نسخة من بياناتك، أو تصحيح أي معلومة غلط، أو حذف حسابك وبياناتك الشخصية بعد انتهاء اشتراكك وتسوية أي مبالغ مستحقة. هننفّذ طلبك في أقرب وقت، مع الاحتفاظ بالسجلات المالية اللي القانون بيطلبها بس.',
        ],
      },
      {
        heading: 'تعديلات على السياسة',
        body: [
          'لو عدّلنا سياسة الخصوصية هنحدّث الصفحة دي ونوضّح تاريخ التعديل، ولو التعديل جوهري هنبلّغك قبل ما يطبّق على حسابك.',
        ],
      },
    ],
    contact: 'عندك سؤال عن بياناتك أو عايز تمارس أي حق من حقوقك؟ كلّمنا على',
  },
  en: {
    title: 'Privacy Policy',
    updated: 'Last updated: December 2026',
    intro: 'Your privacy is part of your membership. This page explains what data we collect when you create an account or join IRON HOUSE, why we need it, how we protect it, and your rights over it.',
    sections: [
      {
        heading: 'What we collect',
        body: [
          'When you create an account we collect your name, email address and mobile number so we can identify you and send booking and membership confirmations. When you join or buy a personal-training package we record the plan type, its start and end dates, and payment status.',
          'While you use the gym we record your check-ins through your personal entry code, plus your class and personal-training bookings, so capacity and reservations stay accurate.',
          'We do not collect health or medical data, and we do not ask for photos or documents unless needed to verify the membership holder at the front desk.',
        ],
      },
      {
        heading: 'How we use your data',
        body: [
          'Your data is used only to run your membership: activating, freezing and renewing it, booking classes and sessions, sending expiry reminders and booking or cancellation confirmations, and issuing payment receipts.',
          'We never sell your data or share it with marketers, and we do not send offers from other companies. Anything you receive from us is about your membership or your bookings.',
        ],
      },
      {
        heading: 'Payments and financial records',
        body: [
          'Payments are recorded with a transaction reference, amount and date for accounting and audit, but your bank card details are never stored with us; payment runs through a secure external gateway.',
          'Financial records are kept for as long as accounting and law require, even after your membership ends, then deleted or anonymised.',
        ],
      },
      {
        heading: 'Who can see your data',
        body: [
          'Front-desk and management staff can see membership and attendance data to operate the gym, and your coach can see only your name and your session bookings with them. Every account has role-based access, and your password is encrypted — no one on the team can see it.',
        ],
      },
      {
        heading: 'Your rights',
        body: [
          'You can request a copy of your data, correction of anything inaccurate, or deletion of your account and personal data after your membership ends and any outstanding amounts are settled. We will act promptly, keeping only the financial records the law requires.',
        ],
      },
      {
        heading: 'Changes to this policy',
        body: [
          'If we change this policy we will update this page with the revision date, and if a change is material we will notify you before it applies to your account.',
        ],
      },
    ],
    contact: 'Questions about your data, or want to exercise any of your rights? Message us on',
  },
};

export default function Page() {
  return <LegalPage content={content} />;
}
