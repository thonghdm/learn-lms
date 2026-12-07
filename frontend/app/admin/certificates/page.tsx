"use client";
import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AdminPageHeader } from "@/components/admin/admin-ui";
import {
  tabListClass,
  tabTriggerClass,
} from "@/components/admin/courses/builder/BuilderUI";
import { CertificateApprovalsPanel } from "@/components/admin/certificates/CertificateApprovalsPanel";
import { CertificateTemplatesPanel } from "@/components/admin/certificates/CertificateTemplatesPanel";
import { SurveyTemplatesPanel } from "@/components/admin/certificates/SurveyTemplatesPanel";
import { useLocale } from "@/lib/i18n/use-locale";

export default function AdminCertificatesPage() {
  const { t } = useLocale();
  const c = t.certificatesAdmin;
  const [outerTab, setOuterTab] = useState("certificates");
  const [innerTab, setInnerTab] = useState("settings");

  return (
    <div className="space-y-5">
      <AdminPageHeader
        eyebrow={c.eyebrow}
        title={c.title}
        description={c.description}
      />

      <Tabs value={outerTab} onValueChange={setOuterTab}>
        <TabsList className={tabListClass} aria-label={c.title}>
          <TabsTrigger className={tabTriggerClass} value="certificates">
            {c.outerTabs.certificates}
          </TabsTrigger>
          <TabsTrigger className={tabTriggerClass} value="surveys">
            {c.outerTabs.surveys}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="certificates" className="space-y-5 pt-4">
          <Tabs value={innerTab} onValueChange={setInnerTab}>
            <TabsList aria-label={c.outerTabs.certificates}>
              <TabsTrigger value="settings">{c.innerTabs.settings}</TabsTrigger>
              <TabsTrigger value="approvals">
                {c.innerTabs.approvals}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="settings" className="pt-4">
              <CertificateTemplatesPanel />
            </TabsContent>

            <TabsContent value="approvals" className="pt-4">
              <CertificateApprovalsPanel />
            </TabsContent>
          </Tabs>
        </TabsContent>

        <TabsContent value="surveys" className="pt-4">
          <SurveyTemplatesPanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}
