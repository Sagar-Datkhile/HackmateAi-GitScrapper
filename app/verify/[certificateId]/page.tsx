'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Loader2, ShieldCheck, ShieldAlert, ArrowLeft, UploadCloud, Search, CheckCircle, FileText } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export default function VerificationPage() {
  const params = useParams();
  const router = useRouter();
  const { toast } = useToast();
  
  const [certId, setCertId] = useState<string>((params.certificateId as string) || '');
  const [loading, setLoading] = useState(false);
  const [fileLoading, setFileLoading] = useState(false);
  const [verificationResult, setVerificationResult] = useState<any>(null);
  
  // File verification
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  // Auto-verify if certificateId is in URL
  useEffect(() => {
    if (params.certificateId && params.certificateId !== 'verify') {
      handleVerify(params.certificateId as string);
    }
  }, [params.certificateId]);

  const handleVerify = async (idToVerify: string) => {
    if (!idToVerify.trim()) return;
    
    setLoading(true);
    setVerificationResult(null);
    
    try {
      const response = await fetch('/api/report/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ certificateId: idToVerify }),
      });
      
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || 'Verification failed');
      }
      
      setVerificationResult(data);
      
      if (data.status === 'valid') {
        toast({
          title: 'Verification Successful',
          description: 'This is a valid, authentic HackMate contribution report.',
        });
      } else {
        toast({
          title: 'Verification Failed',
          description: 'This certificate ID is invalid or could not be verified.',
          variant: 'destructive',
        });
      }
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setSelectedFile(e.target.files[0]);
    }
  };

  const handleVerifyFile = async () => {
    if (!selectedFile) return;
    
    setFileLoading(true);
    setVerificationResult(null);
    
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      
      const response = await fetch('/api/report/verify-file', {
        method: 'POST',
        body: formData,
      });
      
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || 'Verification failed');
      }
      
      setVerificationResult(data);
      
      if (data.status === 'valid') {
        toast({
          title: 'File Verified Successful',
          description: 'This PDF is cryptographically verified and authentic.',
        });
      } else {
        toast({
          title: 'Tampered File Detected',
          description: 'The PDF has been modified or is not authentic.',
          variant: 'destructive',
        });
      }
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message,
        variant: 'destructive',
      });
    } finally {
      setFileLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-white flex flex-col pt-12">
      <div className="container max-w-3xl mx-auto px-4">
        <Button variant="ghost" onClick={() => router.push('/')} className="mb-8 text-neutral-400 hover:text-white">
          <ArrowLeft className="mr-2 h-4 w-4" /> Back to Home
        </Button>
        
        <div className="text-center mb-10">
          <div className="inline-flex items-center justify-center p-3 bg-primary/10 rounded-full mb-4">
            <ShieldCheck className="h-10 w-10 text-primary" />
          </div>
          <h1 className="text-4xl font-bold mb-4 tracking-tight">HackMate Verification Portal</h1>
          <p className="text-xl text-neutral-400 max-w-xl mx-auto">
            Cryptographically verify the authenticity of GitHub Contribution Reports generated on HackMate platform.
          </p>
        </div>

        <Card className="bg-neutral-900 border-neutral-800 shadow-xl overflow-hidden">
          <Tabs defaultValue="certificate" className="w-full">
            <div className="bg-neutral-800/50 p-1 border-b border-neutral-800">
              <TabsList className="grid w-full grid-cols-2 bg-transparent text-neutral-400">
                <TabsTrigger value="certificate" className="data-[state=active]:bg-neutral-800 data-[state=active]:text-white transition-all">
                  Certificate ID
                </TabsTrigger>
                <TabsTrigger value="file" className="data-[state=active]:bg-neutral-800 data-[state=active]:text-white transition-all">
                  Upload PDF
                </TabsTrigger>
              </TabsList>
            </div>
            
            <TabsContent value="certificate" className="p-6 m-0">
              <CardHeader className="px-0 pt-0">
                <CardTitle>Verify via Certificate ID</CardTitle>
                <CardDescription>Enter the unique certificate ID found at the bottom of the report.</CardDescription>
              </CardHeader>
              <div className="flex gap-4">
                <Input 
                  placeholder="e.g. hm-cert-1234..." 
                  value={certId}
                  onChange={(e) => setCertId(e.target.value)}
                  className="bg-neutral-800 border-neutral-700 text-lg flex-1 font-mono tracking-widest text-center"
                />
                <Button 
                  onClick={() => handleVerify(certId)} 
                  disabled={!certId.trim() || loading}
                  size="lg"
                  className="px-8 shadow-[0_0_15px_rgba(var(--primary),0.3)] hover:shadow-[0_0_20px_rgba(var(--primary),0.5)] transition-all"
                >
                  {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Search className="h-5 w-5" />}
                </Button>
              </div>
            </TabsContent>
            
            <TabsContent value="file" className="p-6 m-0">
              <CardHeader className="px-0 pt-0">
                <CardTitle>Verify via PDF Upload</CardTitle>
                <CardDescription>Upload the downloaded PDF report to verify its cryptographic hash.</CardDescription>
              </CardHeader>
              <div className="border-2 border-dashed border-neutral-700 rounded-xl p-8 hover:bg-neutral-800/30 transition-colors flex flex-col items-center justify-center text-center cursor-pointer relative group">
                  <input 
                    type="file" 
                    accept="application/pdf"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    onChange={handleFileChange}
                  />
                  {selectedFile ? (
                    <div className="flex flex-col items-center text-primary">
                      <FileText className="h-12 w-12 mb-3" />
                      <p className="font-medium">{selectedFile.name}</p>
                      <p className="text-sm text-neutral-400 mt-1">Ready to verify</p>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center">
                      <UploadCloud className="h-12 w-12 text-neutral-500 mb-3 group-hover:text-primary transition-colors" />
                      <p className="font-medium text-lg">Click or drag PDF to upload</p>
                      <p className="text-sm text-neutral-500 mt-1">Max file size: 10MB</p>
                    </div>
                  )}
              </div>
              <Button 
                onClick={handleVerifyFile} 
                disabled={!selectedFile || fileLoading}
                size="lg"
                className="w-full mt-6"
              >
                {fileLoading ? (
                  <><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Verifying File...</>
                ) : (
                  <><ShieldCheck className="mr-2 h-5 w-5" /> Validate Integrity</>
                )}
              </Button>
            </TabsContent>
          </Tabs>

          {verificationResult && (
            <div className={`p-8 border-t border-neutral-800 ${verificationResult.status === 'valid' ? 'bg-green-950/20' : 'bg-red-950/20'}`}>
              {verificationResult.status === 'valid' ? (
                <div className="flex flex-col items-center text-center">
                  <div className="h-16 w-16 rounded-full bg-green-500/20 flex items-center justify-center mb-4">
                    <CheckCircle className="h-8 w-8 text-green-500" />
                  </div>
                  <h3 className="text-2xl font-bold text-green-500 mb-2">Authentic Report</h3>
                  <p className="text-neutral-300">
                    This report has been cryptographically verified and is confirmed to be authentic.
                  </p>
                  
                  {verificationResult.data && (
                    <div className="w-full mt-6 text-left bg-neutral-900 rounded-lg p-4 border border-green-900/50">
                       <div className="grid grid-cols-2 gap-4 text-sm">
                         <div>
                           <p className="text-neutral-500 mb-1">Repository</p>
                           <p className="font-mono text-green-400">{verificationResult.data.repoUrl}</p>
                         </div>
                         <div>
                           <p className="text-neutral-500 mb-1">Generated At</p>
                           <p className="font-medium">{new Date(verificationResult.data.timestamp || Date.now()).toLocaleDateString()}</p>
                         </div>
                         <div className="col-span-2">
                           <p className="text-neutral-500 mb-1">Content SHA-256 Hash</p>
                           <p className="font-mono text-xs break-all bg-black/50 p-2 rounded">{verificationResult.data.contentHash}</p>
                         </div>
                       </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center text-center">
                  <div className="h-16 w-16 rounded-full bg-red-500/20 flex items-center justify-center mb-4">
                    <ShieldAlert className="h-8 w-8 text-red-500" />
                  </div>
                  <h3 className="text-2xl font-bold text-red-500 mb-2">Verification Failed</h3>
                  <p className="text-neutral-400">
                    The provided information does not match any authentic HackMate record, or the file has been tampered with.
                  </p>
                </div>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
