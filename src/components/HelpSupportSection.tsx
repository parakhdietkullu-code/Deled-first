import React from 'react';
import { BookOpen, Clock, MapPin, MessageCircle, Phone, ShieldCheck } from 'lucide-react';

export const HelpSupportSection: React.FC = () => {
  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500">
              Official Institutional Helpdesk · DIET Kullu, Jarad (H.P.)
            </p>
            <h2 className="text-xl font-bold text-[#1B365D] font-display">
              Technical & Academic Support Desk
            </h2>
            <p className="text-sm text-slate-700">
              For any technical or academic query, contact:{' '}
              <span className="font-semibold text-slate-900">
                Sh. Ajeet Bodh, Lecturer in English, DIET Kullu
              </span>{' '}
              | Mobile / WhatsApp:{' '}
              <span className="font-mono font-semibold text-[#1B365D] tabular-nums">
                +91-9805170709
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <a
              href="tel:+919805170709"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] transition-colors"
            >
              <Phone className="w-4 h-4" />
              Call +91-9805170709
            </a>
            <a
              href="https://wa.me/919805170709"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-emerald-700 bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              WhatsApp Support
            </a>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <Clock className="w-5 h-5 text-[#1B365D]" />
          <h3 className="text-sm font-bold text-slate-900">Attendance Windows</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Morning Check-In: 09:50 AM – 10:10 AM (Late flagged 10:11 – 10:30 AM). Evening Check-Out: 03:50 PM – 04:10 PM. Both punches required for full Present status.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <MapPin className="w-5 h-5 text-[#1B365D]" />
          <h3 className="text-sm font-bold text-slate-900">Dynamic Geofencing</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Theory days enforce the 150m geofence at DIET Kullu (Jarad, Bhunter). During Course 112 (24-Day) or Course 211 (84-Day) windows, GPS switches to your assigned practicing school.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <ShieldCheck className="w-5 h-5 text-[#1B365D]" />
          <h3 className="text-sm font-bold text-slate-900">Half-Day & Holiday Locks</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Approved First-Half or Second-Half leaves automatically adjust required punch timings. Sundays and 2026 HP Govt. Gazetted Holidays lock check-ins automatically.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <BookOpen className="w-5 h-5 text-[#1B365D]" />
          <h3 className="text-sm font-bold text-slate-900">SCERT Solan Curriculum</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Covers all Part I (101–112) and Part II (201–211) theory, practical, observation, and internship evaluations with School Admin approval and marks verification.
          </p>
        </div>
      </div>
    </div>
  );
};
