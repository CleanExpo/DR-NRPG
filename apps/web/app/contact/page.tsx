import Link from "next/link"
import Header from "@/components/header"
import Footer from "@/components/footer"
import { Phone, Clock, Users, Shield, Headphones, Globe, Zap, BarChart3, Smartphone } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ChatMessage, PhoneCall } from "@/icons"
import { ContactForm } from "./ContactForm"

export default function ContactPage() {

  const supportTeam = [
    {
      name: "Platform Support",
      description: "General platform questions, user onboarding, and platform feature assistance",
      icon: Headphones,
      color: "text-[#00BFA6]",
    },
    {
      name: "Technical Support",
      description: "Platform technical issues, API integration, and system troubleshooting",
      icon: Shield,
      color: "text-[#2196F3]",
    },
    {
      name: "Partnership & Licensing",
      description: "White-label licensing, contractor partnerships, and business collaborations",
      icon: Users,
      color: "text-[#7C4DFF]",
    },
    {
      name: "Enterprise Sales",
      description: "Enterprise platform solutions, custom integrations, and large-scale deployments",
      icon: Globe,
      color: "text-[#FF9800]",
    },
  ]

  return (
    <div className="min-h-screen bg-[#0F1115] text-[#F9FAFB]">
      <Header />
      <main className="py-24">
        <div className="container mx-auto px-6 max-w-6xl">
          <div className="text-center mb-16">
            <div className="inline-flex items-center px-4 py-2 rounded-full bg-[#00BFA6]/10 border border-[#00BFA6]/20 text-[#00BFA6] text-sm font-medium mb-6">
              <Globe className="w-4 h-4 mr-2" />
              Australia's Advanced Restoration Marketplace Platform
            </div>
            <h1 className="font-poppins font-bold text-4xl md:text-5xl text-balance mb-6">
              Contact Our <span className="gradient-text-teal-purple">Platform Team</span>
            </h1>
            <p className="text-xl text-[#9CA3AF] max-w-3xl mx-auto">
              Get in touch with our platform support team for any inquiries, technical assistance, or partnership opportunities. We're here to help you succeed with our restoration marketplace platform.
            </p>
          </div>

          <div className="grid lg:grid-cols-2 gap-12 mb-16">
            {/* Contact Form */}
            <div className="scroll-mt-32 bg-gradient-to-br from-[#1F2937] to-[#0F1115] rounded-2xl p-8 border border-[#374151]">
              <h2 className="font-poppins font-bold text-2xl text-white mb-6">Send us a Message</h2>
              <ContactForm />
            </div>

            {/* Quick Contact Information */}
            <div className="space-y-8">
              <div className="bg-gradient-to-br from-[#1F2937] to-[#0F1115] rounded-2xl p-6 border border-[#374151]">
                <div className="flex items-center mb-4">
                  <PhoneCall size="lg" className="mr-3" aria-hidden="true" />
                  <h3 className="font-poppins font-semibold text-xl text-white">Contact Form</h3>
                </div>
                <p className="text-[#9CA3AF] mb-2">General Inquiries</p>
                <p className="text-[#00BFA6] font-semibold text-lg">Complete the intake form</p>
                <p className="text-[#9CA3AF] text-sm">We aim to respond within one business day</p>
              </div>

              <div className="bg-gradient-to-br from-[#1F2937] to-[#0F1115] rounded-2xl p-6 border border-[#374151]">
                <div className="flex items-center mb-4">
                  <Clock className="h-6 w-6 text-[#FF9800] mr-3" />
                  <h3 className="font-poppins font-semibold text-xl text-white">Business Hours</h3>
                </div>
                <div className="space-y-1 text-[#9CA3AF]">
                  <p>Monday - Friday: 8:00 AM - 6:00 PM</p>
                  <p>Saturday: 9:00 AM - 2:00 PM</p>
                  <p>Sunday: Closed</p>
                </div>
                <p className="text-[#00BFA6] font-semibold mt-3">Report a claim online at any time</p>
              </div>
            </div>
          </div>

          <div className="mb-16">
            <h2 className="font-poppins font-bold text-3xl text-center mb-12">
              Support <span className="gradient-text-teal-purple">Team</span>
            </h2>
            <div className="grid md:grid-cols-2 gap-6">
              {supportTeam.map((team, index) => (
                <div
                  key={index}
                  className="bg-gradient-to-br from-[#1F2937] to-[#0F1115] rounded-2xl p-6 border border-[#374151]"
                >
                  <div className="flex items-center mb-4">
                    <team.icon className={`h-6 w-6 ${team.color} mr-3`} />
                    <h3 className="font-poppins font-semibold text-lg text-white">{team.name}</h3>
                  </div>
                  <p className="text-[#9CA3AF] mb-4 text-sm leading-relaxed">{team.description}</p>
                  <div className="flex items-center">
                    <Phone className="h-4 w-4 text-[#9CA3AF] mr-2" />
                    <span className={`text-sm ${team.color}`}>Use the contact form above</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mb-16">
            <h2 className="font-poppins font-bold text-3xl text-center mb-12">
              Platform <span className="gradient-text-teal-purple">Features</span>
            </h2>
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
              <div className="bg-gradient-to-br from-[#1F2937] to-[#0F1115] rounded-2xl p-8 border border-[#374151] text-center">
                <Zap className="h-12 w-12 text-[#00BFA6] mx-auto mb-4" />
                <h3 className="font-poppins font-semibold text-xl text-white mb-3">Smart Contractor Matching</h3>
                <p className="text-[#9CA3AF] text-sm">Smart algorithm connects clients with the most suitable contractors based on location, expertise, and project requirements.</p>
              </div>

              <div className="bg-gradient-to-br from-[#1F2937] to-[#0F1115] rounded-2xl p-8 border border-[#374151] text-center">
                <BarChart3 className="h-12 w-12 text-[#2196F3] mx-auto mb-4" />
                <h3 className="font-poppins font-semibold text-xl text-white mb-3">Real-Time Analytics</h3>
                <p className="text-[#9CA3AF] text-sm">Comprehensive dashboard with project tracking, performance metrics, and business insights for all platform users.</p>
              </div>

              <div className="bg-gradient-to-br from-[#1F2937] to-[#0F1115] rounded-2xl p-8 border border-[#374151] text-center">
                <Smartphone className="h-12 w-12 text-[#7C4DFF] mx-auto mb-4" />
                <h3 className="font-poppins font-semibold text-xl text-white mb-3">Mobile-First Design</h3>
                <p className="text-[#9CA3AF] text-sm">Access your platform dashboard, manage projects, and communicate with stakeholders from anywhere, anytime.</p>
              </div>
            </div>
          </div>

          <div className="bg-gradient-to-br from-[#1F2937] to-[#0F1115] rounded-2xl p-8 border border-[#374151] text-center">
            <h3 className="font-poppins font-bold text-2xl text-white mb-4">Is your property damaged?</h3>
            <p className="text-[#9CA3AF] mb-6">Report a claim online at any time. For anything else, use the form on this page.</p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Button asChild className="bg-[#00BFA6] hover:bg-[#00A693] text-[#0F1115] font-semibold">
                <Link href="/claim/step-1">
                  <ChatMessage size="sm" className="mr-2" aria-hidden="true" />
                  Report a claim
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  )
}
