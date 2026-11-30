import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  publicTestimonialListResponseSchema,
  testimonialSourceResponseSchema,
  testimonialListResponseSchema,
  testimonialResponseSchema,
  type CreateTestimonialInput,
  type Testimonial as TestimonialDto,
  type TestimonialCategory,
} from '@aseb/shared';

import { apiRequest } from './api.js';
import { useAuth } from './auth.js';

/** Approved testimonials only, optionally one category; safe to call signed-out. */
export function usePublicTestimonialsQuery(
  page = 1,
  pageSize = 12,
  category: TestimonialCategory | null = null,
) {
  return useQuery({
    queryKey: ['testimonials', 'public', page, pageSize, category],
    queryFn: () =>
      apiRequest(
        `/api/testimonials?page=${page}&pageSize=${pageSize}${category ? `&category=${category}` : ''}`,
        { schema: publicTestimonialListResponseSchema },
      ),
  });
}

/** The caller's own reviews, with status, so the page can show "menunggu moderasi". */
export function useMyTestimonialsQuery(page = 1, pageSize = 20) {
  const { token, status } = useAuth();

  return useQuery({
    queryKey: ['testimonials', 'mine', token, page, pageSize],
    enabled: status === 'signed-in' && token !== null,
    queryFn: () =>
      apiRequest(`/api/testimonials/mine?page=${page}&pageSize=${pageSize}`, {
        token,
        schema: testimonialListResponseSchema,
      }),
  });
}

/** Whether the signed-in caller has already reviewed this exact audit or enhancement. */
export function useMyTestimonialForSourceQuery(category: TestimonialCategory, sourceId: string) {
  const { token, status } = useAuth();

  return useQuery({
    queryKey: ['testimonials', 'mine', 'source', token, category, sourceId],
    enabled: status === 'signed-in' && token !== null && sourceId.length > 0,
    queryFn: () =>
      apiRequest(
        `/api/testimonials/mine/source?category=${category}&sourceId=${encodeURIComponent(sourceId)}`,
        {
          token,
          schema: testimonialSourceResponseSchema,
        },
      ),
  });
}

export function useSubmitTestimonialMutation() {
  const { token } = useAuth();
  const queryClient = useQueryClient();

  return useMutation<TestimonialDto, Error, CreateTestimonialInput>({
    mutationFn: async (input) => {
      const response = await apiRequest('/api/testimonials', {
        method: 'POST',
        body: input,
        token,
        schema: testimonialResponseSchema,
      });
      return response.testimonial;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['testimonials'] });
    },
  });
}
